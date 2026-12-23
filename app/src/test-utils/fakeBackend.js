import { vi } from 'vitest';
import { BackendError } from '../lib/backend/errors.js';

/**
 * account-and-devices-ui — a stateful fake `BackendClient` for the screen tests
 * (tech-plan §6). It models the SEAM, not the server's HTTP: the facts the
 * screens must respect are reproduced on purpose so a screen that forgets them
 * fails here:
 *
 *   - `getSession()` is the stored session; the screen sees it only after
 *     `refreshSession()` (BackendProvider keeps React state).
 *   - `getAccount()` returns the SERVER's account and patches the stored session.
 *   - `setSyncEnabled()` does NOT patch the stored session (HttpBackend._patchAccount
 *     runs on account calls only), so a screen that skips the follow-up
 *     `getAccount()` keeps showing the old flag.
 *   - `deleteAccount()` keeps the session and does the seam's best-effort getAccount.
 *   - a dead-token rejection clears the stored session before it rejects
 *     (`die()` / `dieOn()`).
 *   - `signOut()` always drops the session.
 */

/** Sentinel: a screen must never render a server `message` (errors.md). */
export const SERVER_MESSAGE = 'SERVER-MESSAGE-MUST-NOT-BE-RENDERED';
export const TOKEN = 'tok-secret-1';
export const EMAIL = 'ana@example.com';

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;

export function backendError(code, details) {
  return new BackendError(code, SERVER_MESSAGE, { details });
}

export function makeAccount(over = {}) {
  return { id: 'acc_1', email: EMAIL, credits: 0, syncEnabled: false, createdAt: '2026-12-01T00:00:00.000Z', ...over };
}

export function makeSession(accountOver = {}, over = {}) {
  return { token: TOKEN, expiresAt: '2027-06-01T00:00:00.000Z', account: makeAccount(accountOver), ...over };
}

export function makeDevice(over = {}) {
  return {
    deviceId: 'dev_1',
    platform: 'zepp-os',
    model: 'GTR 4',
    deviceName: 'Amazfit GTR 4',
    linkedAt: '2026-12-10T10:00:00.000Z',
    lastSeenAt: '2026-12-20T10:00:00.000Z',
    ...over,
  };
}

/** A promise the test resolves/rejects by hand (busy states, "no second request"). */
export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * @param {{ account?: object|null, session?: object|null, devices?: object[], overrides?: Record<string, Function> }} [opts]
 *   `account`: shorthand for a signed-in session whose account has these fields (null = signed out).
 *   `session`: a full session (wins over `account`).
 *   `overrides`: replace any method (each is wrapped in vi.fn).
 */
export function makeFakeClient({ account, session, devices = [], overrides = {} } = {}) {
  const initial = session !== undefined ? session : account === undefined || account === null ? null : makeSession(account);
  const state = {
    session: initial,
    /** The account as the server knows it. */
    server: initial ? { ...initial.account } : makeAccount(),
    devices: devices.map((d) => ({ ...d })),
    nextDevice: makeDevice({ deviceId: 'dev_new', deviceName: 'Amazfit Balance', model: 'Balance', lastSeenAt: null }),
  };

  const patchSession = (acct) => {
    if (state.session) state.session = { ...state.session, account: { ...acct } };
    return acct;
  };
  /** The seam's dead-token behaviour: clear the stored session, then reject `session_expired`. */
  const die = (code = 'session_expired') => {
    state.session = null;
    throw backendError(code);
  };

  const client = {
    isRemote: true,
    state,
    die,
    getSession: () => state.session,

    requestCode: vi.fn(async () => ({ resendAfter: 180 })),
    signInWithCode: vi.fn(async (email) => {
      state.session = makeSession({ ...state.server, email });
      return { session: state.session, created: false };
    }),
    restoreAccount: vi.fn(async () => {
      delete state.server.deletionScheduledFor;
      return patchSession({ ...state.server });
    }),
    signOut: vi.fn(async () => {
      state.session = null;
    }),
    getAccount: vi.fn(async () => {
      if (!state.session) die();
      return patchSession({ ...state.server });
    }),
    deleteAccount: vi.fn(async () => {
      state.server.deletionScheduledFor = new Date(Date.now() + 15 * DAY).toISOString();
      patchSession({ ...state.server }); // the seam's best-effort getAccount
      return { deletedWithin: 'P16D' };
    }),

    setSyncEnabled: vi.fn(async (enabled) => {
      state.server.syncEnabled = enabled; // server truth only; the stored session is NOT patched
      return { enabled };
    }),

    listDevices: vi.fn(async () => state.devices.map((d) => ({ ...d }))),
    claimDevice: vi.fn(async () => {
      const d = { ...state.nextDevice };
      state.devices.push(d);
      return d;
    }),
    revokeDevice: vi.fn(async (id) => {
      state.devices = state.devices.filter((d) => d.deviceId !== id);
    }),

    // The UI never asks whether the user is Plus (D4): a call here is a bug.
    getSubscription: vi.fn(async () => {
      throw new Error('getSubscription must not be called by this feature (D4/DD-004)');
    }),
  };

  for (const [name, fn] of Object.entries(overrides)) client[name] = vi.fn(fn);

  /** From now on these methods behave like a dead token: the session is cleared, then `session_expired` rejects. */
  client.dieOn = (...methods) => {
    for (const name of methods) client[name] = vi.fn(async () => die());
    return client;
  };
  return client;
}
