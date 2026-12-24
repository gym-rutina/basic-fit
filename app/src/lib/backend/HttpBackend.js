/**
 * Real backend adapter: every method's HTTP shape matches contract/openapi.yaml.
 * Nothing constructs it until a valid VITE_BACKEND_URL is set (createBackend()).
 *
 * Three responsibilities live HERE and nowhere else:
 *  - attach the tenant, contract-version and bearer headers on every request;
 *  - translate HTTP into BackendError via toBackendError(), so screens never
 *    see a status code and a raw fetch error never escapes;
 *  - on a 401 to an authenticated request (a dead token: `unauthorized`,
 *    `session_expired`): clear the stored session and surface `session_expired`
 *    (a DEGRADE_SILENTLY code, so the caller reverts to offline). The one
 *    exception is `invalid_code`: a wrong restore code is a bad code, not a
 *    dead session, so it keeps the session and its own code. The branch is on
 *    the body `code`, never on the status alone.
 *
 * It has NO club-equipment method: anonymous reports travel through the shipped
 * reportOutbox / reportFlush, the one queue and the one transport.
 */

import { toBackendError, BackendError } from './errors.js';
import { readSession, writeSession, clearSession } from './sessionStorage.js';

/** The contract MAJOR sent as X-Contract-Version. Bump with openapi.yaml info.version's major. */
export const CONTRACT_MAJOR = '0';

/** @typedef {import('./types').BackendClient} BackendClient */

/** @implements {BackendClient} */
export class HttpBackend {
  /**
   * @param {{ baseUrl: string, tenantId: string, fetchImpl?: typeof fetch }} config
   *   baseUrl and tenantId come from resolveCollectorConfig() via createBackend().
   */
  constructor({ baseUrl, tenantId, fetchImpl }) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.tenantId = tenantId;
    this._fetch = fetchImpl || ((...args) => globalThis.fetch(...args));
    this._session = readSession();
  }

  get isRemote() {
    return true;
  }

  getSession() {
    return this._session;
  }

  /**
   * @param {string} path
   * @param {{ method?: string, body?: unknown, auth?: boolean, headers?: Record<string,string>, query?: Record<string,string|undefined> }} [opts]
   *   auth: false for the requests that precede a session (code requests, code
   *   sign-in, public reads).
   * @returns {Promise<{ status: number, payload: any }>} the HTTP status is
   *   needed by one caller only (signInWithCode: 201 = account created).
   */
  async _send(path, opts = {}) {
    const { method = 'GET', body, auth = true, headers = {}, query } = opts;

    let url = `${this.baseUrl}${path}`;
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined) search.set(k, v);
    if ([...search].length > 0) url += `?${search}`;

    let res;
    try {
      res = await this._fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Contract-Version': CONTRACT_MAJOR,
          'X-Tenant-Id': this.tenantId,
          ...(auth && this._session ? { Authorization: `Bearer ${this._session.token}` } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw toBackendError(null, undefined);
    }

    if (res.status === 204) return { status: 204, payload: undefined };

    let payload;
    try {
      payload = await res.json();
    } catch {
      payload = undefined;
    }

    if (!res.ok) {
      const err = toBackendError(res.status, payload);
      // 412: the body is the current snapshot, which the caller merges with (contract SyncConflict).
      if (res.status === 412) err.snapshot = payload;
      if (res.status === 401 && auth && err.code !== 'invalid_code') {
        this._session = null;
        clearSession();
        if (err.code !== 'session_expired') {
          throw new BackendError('session_expired', err.message, { cause: err });
        }
      }
      throw err;
    }
    return { status: res.status, payload };
  }

  /** @see _send. Resolves the payload only. */
  async _req(path, opts) {
    return (await this._send(path, opts)).payload;
  }

  _setSession(session) {
    this._session = session;
    writeSession(session);
    return session;
  }

  _dropSession() {
    this._session = null;
    clearSession();
  }

  /** Write the account the server just returned into the stored session; token and expiry stay. No session, no write. */
  _patchAccount(account) {
    if (this._session) this._setSession({ ...this._session, account });
    return account;
  }

  // ── account ───────────────────────────────────────────────────────────
  /** Mails a code. Serves sign-in and restore; writes nothing to storage. */
  requestCode(email, locale) {
    // `locale: undefined` is dropped by JSON.stringify, so it is omitted from the body.
    return this._req('/v1/account/codes', { method: 'POST', body: { email, locale }, auth: false });
  }
  /** `code` goes out verbatim as a string (zeros kept). 201 = this code created the account. */
  async signInWithCode(email, code) {
    const { status, payload } = await this._send('/v1/account/session', { method: 'POST', body: { email, code }, auth: false });
    return { session: this._setSession(payload), created: status === 201 };
  }
  async signOut() {
    try {
      await this._req('/v1/account/session', { method: 'DELETE' });
    } finally {
      this._dropSession();
    }
  }
  async getAccount() {
    return this._patchAccount(await this._req('/v1/account'));
  }
  /** Keeps the session: the token still opens account management while the deletion is pending (restoreAccount). */
  async deleteAccount() {
    const out = await this._req('/v1/account', { method: 'DELETE' });
    try {
      await this.getAccount(); // best effort: stores deletionScheduledFor; a 401 here already cleared the session
    } catch {
      // The deletion is scheduled either way; the date is refreshed by the next getAccount().
    }
    return out;
  }
  /** Needs a fresh code requested with requestCode(session.account.email). The body never carries an email. */
  async restoreAccount(code) {
    return this._patchAccount(await this._req('/v1/account/restore', { method: 'POST', body: { code } }));
  }

  // ── devices ───────────────────────────────────────────────────────────
  async listDevices() {
    return (await this._req('/v1/devices')).devices;
  }
  /** `code` goes out verbatim as a string (zeros kept). */
  claimDevice(code) {
    return this._req('/v1/devices/claim', { method: 'POST', body: { code } });
  }
  revokeDevice(deviceId) {
    return this._req(`/v1/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' });
  }

  // ── credits ───────────────────────────────────────────────────────────
  getCreditPacks(locale) {
    return this._req('/v1/credits/packs', { auth: false, query: { locale } });
  }
  getCreditBalance() {
    return this._req('/v1/credits');
  }
  startCheckout(input) {
    return this._req('/v1/credits/checkout', { method: 'POST', body: input });
  }

  // ── subscription ──────────────────────────────────────────────────────
  getSubscription() {
    return this._req('/v1/subscription');
  }
  startSubscriptionCheckout(input) {
    return this._req('/v1/subscription/checkout', { method: 'POST', body: input });
  }
  openSubscriptionPortal() {
    return this._req('/v1/subscription/portal', { method: 'POST' });
  }

  // ── withdrawals ───────────────────────────────────────────────────────
  submitWithdrawal(input) {
    return this._req('/v1/withdrawals', { method: 'POST', body: input });
  }

  // ── generation ────────────────────────────────────────────────────────
  startGeneration(intake) {
    return this._req('/v1/generations', { method: 'POST', body: intake });
  }
  getGeneration(jobId) {
    return this._req(`/v1/generations/${encodeURIComponent(jobId)}`);
  }

  // ── sync ──────────────────────────────────────────────────────────────
  setSyncEnabled(enabled) {
    return this._req('/v1/sync/enabled', { method: 'PUT', body: { enabled } });
  }
  fetchSnapshot() {
    return this._req('/v1/sync');
  }
  pushSnapshot(envelope, ifMatch) {
    return this._req('/v1/sync', { method: 'PUT', body: envelope, headers: { 'If-Match': ifMatch } });
  }
}
