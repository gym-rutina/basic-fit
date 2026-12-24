/**
 * cloud-sync — the sync engine (tech-plan §4): gates, first-sync setup, one run, turn-off, error → status.
 * Framework-free; every dependency on the UI goes through `getState()` / `subscribe()` and events.js.
 */

import { applyMerge, getSyncStates, patchSyncState, readAllForBackup } from '../db.js';
import { CURRENT_FORMAT_VERSION } from '../backupFormat.js';
import { readAllSettings, writeAllSettings } from '../settingsRegistry.js';
import { validateImportedRutina } from '../validateImport.js';
import { APP_VERSION } from '../appVersion.js';
import { mergeSync, canonical, hashText } from './merge.js';
import { onLocalChange, emitDataChanged } from './events.js';

const PUT_ATTEMPTS = 3;

/** Seam code → [status, stored error]. Anything else is `failed` / `generic`. */
const FAILURES = {
  backend_unavailable: ['offline', 'offline'],
  rate_limited: ['rate-limited', 'rate_limited'],
  snapshot_too_large: ['full', 'full'],
  plus_required: ['plus', null],
  sync_not_enabled: ['off-elsewhere', null],
  session_expired: ['session-ended', null],
  unauthorized: ['session-ended', null],
};

const IDLE = Object.freeze({
  accountId: null,
  loaded: false,
  running: false,
  setUp: false,
  lastSyncedAt: null,
  error: null,
  notice: null, // 'plus' | 'off-elsewhere' | 'session-ended'
  cause: null,
});

const newer = (snapshot) => snapshot?.formatVersion > CURRENT_FORMAT_VERSION;
const listed = (sessions) => sessions.filter((s) => !(s.status === 'active' && s.source === 'watch')).length;

export function createSyncEngine({ client, validateRutina = validateImportedRutina, now = Date.now }) {
  let state = IDLE;
  const listeners = new Set();
  const setState = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const accountId = () => client.getSession()?.account?.id ?? null;
  const recordOf = async (id) => (await getSyncStates()).find((r) => r.accountId === id);

  /** The stored record of the signed-in account into the state, applied together with `patch`. */
  async function load(patch) {
    const id = accountId();
    const record = id === null ? undefined : await recordOf(id);
    const same = state.accountId === id;
    setState({
      ...(same ? null : IDLE),
      running: state.running,
      accountId: id,
      loaded: true,
      setUp: Boolean(record?.setUp),
      lastSyncedAt: record?.lastSyncedAt ?? null,
      error: record ? record.error ?? null : same ? state.error : null,
      ...patch,
    });
  }

  /** One operation at a time, in this tab and across tabs. */
  let chain = Promise.resolve();
  const exclusive = (operation) => {
    const locks = globalThis.navigator?.locks;
    const next = chain.then(() => (locks ? locks.request('rutina-sync', operation) : operation()));
    chain = next.catch(() => {});
    return next;
  };

  // A change made after a run has read the phone is not in its upload: run once more.
  let changedSince = false;
  onLocalChange(() => {
    changedSince = true;
  });

  // How an operation ended, published together with `running: false` so a failure never shows as
  // still running.
  let ending = null;
  async function settle() {
    const patch = ending;
    ending = null;
    await load({ running: false, ...patch });
  }

  async function fetchCloud() {
    try {
      return await client.fetchSnapshot();
    } catch (err) {
      if (err.code === 'no_snapshot') return null;
      throw err;
    }
  }

  async function apply(id, cloud, setUp) {
    let merged;
    let record;
    const before = readAllSettings();
    const changed = await applyMerge((local) => {
      changedSince = false;
      const existing = local.syncStates.find((r) => r.accountId === id);
      merged = mergeSync({ local: { ...local, settings: before }, cloud, base: existing?.base ?? null, validateRutina });
      record = {
        lastSyncedAt: null,
        error: null,
        ...existing,
        accountId: id,
        setUp: setUp || Boolean(existing?.setUp),
        base: merged.uploadNeeded ? merged.confirmed : merged.base,
      };
      // Data exchanged with one account ends "set up" for every other (D13).
      const others = local.syncStates.filter((r) => r.accountId !== id && r.setUp).map((r) => ({ ...r, setUp: false }));
      return { ...merged.local, syncStates: [record, ...others] };
    });
    const missing = Object.entries(merged.local.settings).filter(([key]) => !(key in before));
    if (missing.length > 0) writeAllSettings(Object.fromEntries(missing));
    if (changed || missing.length > 0) emitDataChanged({ deletedActiveId: merged.deletedActiveId });
    return { merged, record };
  }

  async function failure(id, err) {
    const [status, error] = FAILURES[err.code] ?? ['failed', 'generic'];
    const notice = status === 'plus' || status === 'off-elsewhere' || status === 'session-ended' ? status : null;
    if (status === 'off-elsewhere') await patchSyncState(id, { setUp: false, error: null });
    else await patchSyncState(id, { error });
    if (status === 'off-elsewhere' || err.code === 'account_deletion_pending') {
      try {
        await client.getAccount();
      } catch {
        // The stored flag is refreshed by the next account request.
      }
    }
    ending = { error, notice, cause: err };
    return { status, cause: err };
  }

  async function updateNeeded(id) {
    await patchSyncState(id, { error: 'update' });
    ending = { error: 'update' };
    return { status: 'update-needed' };
  }

  async function succeeded(id, base) {
    const lastSyncedAt = new Date(now()).toISOString();
    await patchSyncState(id, { base, lastSyncedAt, error: null, fullFingerprint: undefined });
    setState({ error: null, lastSyncedAt });
  }

  /** Uploads the merge, merging again on a lost compare-and-swap (D10). */
  async function upload(id, cloud, result) {
    let snapshot = cloud;
    let { merged } = result;
    const { fullFingerprint } = result.record;
    for (let attempt = 1; merged.uploadNeeded; attempt += 1) {
      const fingerprint = fullFingerprint && hashText(canonical(merged.data));
      if (fingerprint && fingerprint === fullFingerprint) {
        await patchSyncState(id, { error: 'full' });
        ending = { error: 'full' };
        return { status: 'full' };
      }
      const body = {
        formatVersion: CURRENT_FORMAT_VERSION,
        appVersion: String(APP_VERSION),
        exportedAt: new Date(now()).toISOString(),
        data: merged.data,
      };
      try {
        await client.pushSnapshot(body, snapshot ? String(snapshot.revision) : '0');
        break;
      } catch (err) {
        if (err.code === 'snapshot_too_large') {
          await patchSyncState(id, { fullFingerprint: hashText(canonical(merged.data)) });
        }
        if (err.code !== 'revision_mismatch' && err.code !== 'no_snapshot') throw err;
        if (attempt === PUT_ATTEMPTS) throw err;
        snapshot = err.snapshot ?? (await fetchCloud());
        if (newer(snapshot)) return updateNeeded(id);
        ({ merged } = await apply(id, snapshot, false));
      }
    }
    await succeeded(id, merged.base);
    return { status: 'synced' };
  }

  async function run(id, { setUp = false, ...given } = {}) {
    setState({ accountId: id, running: true, notice: null, cause: null });
    try {
      let outcome;
      let snapshot = 'snapshot' in given ? given.snapshot : await fetchCloud();
      for (;;) {
        if (newer(snapshot)) return await updateNeeded(id);
        const result = await apply(id, snapshot, setUp);
        outcome = await upload(id, snapshot, result);
        if (outcome.status !== 'synced' || !changedSince) return outcome;
        snapshot = await fetchCloud();
      }
    } catch (err) {
      return await failure(id, err);
    } finally {
      // One update: the row never shows "set up" without its last-synced time.
      await settle();
    }
  }

  /** Download and merge without uploading. */
  async function download(id) {
    setState({ accountId: id, running: true, notice: null, cause: null });
    try {
      const snapshot = await fetchCloud();
      if (newer(snapshot)) return await updateNeeded(id);
      if (snapshot) await apply(id, snapshot, false);
      return { status: 'synced' };
    } catch (err) {
      return await failure(id, err);
    } finally {
      await settle();
    }
  }

  let inFlight = null;

  /** Concurrent callers share the run. */
  function syncNow() {
    inFlight ??= exclusive(async () => {
      const session = client.getSession();
      if (!session) return { status: 'signed-out' };
      if (!session.account.syncEnabled) return { status: 'off' };
      const record = await recordOf(session.account.id);
      if (!record?.setUp) return { status: 'not-set-up' };
      return run(session.account.id);
    }).then(
      (outcome) => {
        inFlight = null;
        // Signalled after the run's last look, while callers still joined it.
        if (outcome.status === 'synced' && changedSince) void syncNow();
        return outcome;
      },
      (err) => {
        inFlight = null;
        throw err;
      }
    );
    return inFlight;
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load,
    syncNow,

    /** After consent. Resolves `confirm` (nothing written) when the user has to agree to combining. */
    beginSetup() {
      return exclusive(async () => {
        const id = accountId();
        if (id === null) return { status: 'signed-out' };
        setState({ accountId: id, running: true, notice: null, error: null, cause: null });
        try {
          const snapshot = await fetchCloud();
          if (newer(snapshot)) return await updateNeeded(id);
          const local = await readAllForBackup();
          const otherAccount = (await getSyncStates()).some((r) => r.accountId !== id);
          const phone = { rutinas: local.rutinas.length, sessions: listed(local.sessions) };
          const remote = {
            rutinas: snapshot?.data.rutinas.length ?? 0,
            sessions: listed(snapshot?.data.sessions ?? []),
          };
          const holds = (side) => side.rutinas > 0 || side.sessions > 0;
          if (holds(phone) && (holds(remote) || otherAccount)) {
            return { status: 'confirm', phone, cloud: remote, otherAccount, hasCurrent: local.activeRutinaId != null };
          }
          return await run(id, { snapshot, setUp: true });
        } catch (err) {
          return await failure(id, err);
        } finally {
          await settle();
        }
      });
    },

    confirmSetup() {
      return exclusive(async () => {
        const id = accountId();
        return id === null ? { status: 'signed-out' } : run(id, { setUp: true });
      });
    },

    pull() {
      return exclusive(async () => {
        const id = accountId();
        return id === null ? { status: 'signed-out' } : download(id);
      });
    },

    /** Downloads first, then deletes the cloud copy at once (D11, D12). A failed delete rejects. */
    turnOff({ anyway = false } = {}) {
      return exclusive(async () => {
        const id = accountId();
        if (id === null) return { status: 'signed-out' };
        const pulled = await download(id);
        if (!anyway && pulled.status !== 'synced' && pulled.status !== 'off-elsewhere') {
          return pulled.status === 'session-ended' ? pulled : { status: 'download-failed', cause: pulled.cause };
        }
        await client.setSyncEnabled(false);
        await patchSyncState(id, { setUp: false, base: null, error: null, fullFingerprint: undefined });
        setState({ setUp: false, error: null, notice: null });
        return { status: 'off' };
      });
    },
  };
}
