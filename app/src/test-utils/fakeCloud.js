import { vi } from 'vitest';
import { BackendError } from '../lib/backend/errors.js';

/**
 * cloud-sync — one account's `/v1/sync` as the backend behaves (backend sync handler): opt-in flag,
 * one snapshot replaced whole under compare-and-swap (`If-Match`, "0" when nothing is stored), no merging,
 * and the watch push appending to it. `client(accountId)` is a BackendClient for one phone.
 */
export const SERVER_MESSAGE = 'SERVER-MESSAGE-MUST-NOT-BE-RENDERED';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
export const cloudError = (code) => new BackendError(code, SERVER_MESSAGE);

export function envelope(data = {}, over = {}) {
  return {
    formatVersion: 1,
    appVersion: '1.0.0',
    exportedAt: '2026-12-01T00:00:00.000Z',
    data: { rutinas: [], activeRutinaId: null, sessions: [], lastWeights: [], settings: {}, ...data },
    ...over,
  };
}

export function makeFakeCloud() {
  const accounts = new Map();
  const account = (id) => {
    if (!accounts.has(id)) accounts.set(id, { enabled: false, snapshot: null, revision: 0 });
    return accounts.get(id);
  };

  const cloud = {
    /** Every request, in order: 'get' | 'put' | 'enable' | 'disable' | 'account'. */
    log: [],
    account,
    data: (id = 'acc_1') => clone(account(id).snapshot?.data),
    seed(data, { id = 'acc_1', enabled = true, ...over } = {}) {
      const a = account(id);
      a.enabled = enabled;
      a.snapshot = envelope(clone(data), over);
      a.revision += 1;
    },
    /** What an accepted watch push does: replace-or-append by session id, new revision. */
    watchPush(session, id = 'acc_1') {
      const a = account(id);
      const sessions = a.snapshot.data.sessions.filter((s) => s.id !== session.id);
      a.snapshot.data.sessions = [...sessions, { ...clone(session), source: 'watch' }];
      a.revision += 1;
    },

    /** A client for one phone signed in to `id`. `fail.<method> = code` makes that method reject. */
    client(id = 'acc_1', { syncEnabled } = {}) {
      const a = account(id);
      if (syncEnabled !== undefined) a.enabled = syncEnabled;
      const make = () => ({ id, email: `${id}@example.com`, credits: 0, syncEnabled: a.enabled, createdAt: '2026-12-01T00:00:00.000Z' });
      let session = { token: `tok-${id}`, expiresAt: '2027-06-01T00:00:00.000Z', account: make() };
      const fail = {};
      const call = (method, entry, run) =>
        vi.fn(async (...args) => {
          if (entry) cloud.log.push(entry);
          if (fail[method]) {
            if (fail[method] === 'session_expired') session = null;
            throw cloudError(fail[method]);
          }
          return run(...args);
        });
      const meta = () => ({ revision: String(a.revision), storedAt: '2026-12-24T00:00:00.000Z' });

      return {
        isRemote: true,
        fail,
        getSession: () => session,
        signOutNow: () => {
          session = null;
        },
        getAccount: call('getAccount', 'account', () => {
          session = { ...session, account: make() };
          return session.account;
        }),
        listDevices: call('listDevices', null, () => []),
        signOut: call('signOut', null, () => {
          session = null;
        }),
        deleteAccount: call('deleteAccount', null, () => ({ deletedWithin: 'P16D' })),
        setSyncEnabled: vi.fn(async (enabled) => {
          cloud.log.push(enabled ? 'enable' : 'disable');
          if (fail.setSyncEnabled) throw cloudError(fail.setSyncEnabled);
          a.enabled = enabled;
          if (!enabled) a.snapshot = null;
          return { enabled };
        }),
        fetchSnapshot: call('fetchSnapshot', 'get', () => {
          if (!a.enabled) throw cloudError('sync_not_enabled');
          if (!a.snapshot) throw cloudError('no_snapshot');
          return { ...clone(a.snapshot), ...meta() };
        }),
        pushSnapshot: call('pushSnapshot', 'put', (body, ifMatch) => {
          if (!a.enabled) throw cloudError('sync_not_enabled');
          const current = a.snapshot ? String(a.revision) : '0';
          if (ifMatch !== current) {
            if (!a.snapshot) throw cloudError('no_snapshot');
            const err = cloudError('revision_mismatch');
            err.snapshot = { ...clone(a.snapshot), ...meta() };
            throw err;
          }
          a.snapshot = clone(body);
          a.revision += 1;
          return meta();
        }),
      };
    },
  };
  return cloud;
}
