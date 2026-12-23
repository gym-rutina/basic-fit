import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpBackend, CONTRACT_MAJOR } from './HttpBackend.js';
import { BackendError, shouldDegradeSilently, retryAfterSeconds } from './errors.js';
import { SESSION_STORAGE_KEY } from './sessionStorage.js';
import { loadOpenApi } from '../../../../scripts/contract/helpers.mjs';

/**
 * backend-bootstrap AC15 (tech-plan.md §2 D4/D5/D6) — the real transport adapter,
 * exercised through an INJECTED fetch (no network, no server). It owns three
 * things and nothing else: attach the tenant/contract/bearer headers, turn HTTP
 * into BackendError, and clear the session on 401. It never lets a raw fetch
 * error escape (cloud spec AC6).
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://api.example.com';
const future = () => new Date(Date.now() + 3600_000).toISOString();

const ACCOUNT = { id: 'acc_1', email: 'a@b.c', credits: 0, syncEnabled: false, createdAt: '2026-12-01T00:00:00.000Z' };
const SCHEDULED = { ...ACCOUNT, deletionScheduledFor: '2026-12-30T10:00:00.000Z' };
const sessionBody = (over = {}) => ({ token: 't-1', expiresAt: future(), account: ACCOUNT, ...over });

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function make(fetchImpl, over = {}) {
  return new HttpBackend({ baseUrl: BASE, tenantId: 'basicfit', fetchImpl, ...over });
}
const headersOf = (call) => Object.fromEntries(Object.entries(call[1].headers).map(([k, v]) => [k.toLowerCase(), v]));

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('headers', () => {
  it('sends Content-Type, X-Tenant-Id and X-Contract-Version (major "0") on every request', async () => {
    const f = vi.fn(async () => json({ ok: true }));
    await make(f).getCreditBalance().catch(() => {});
    const h = headersOf(f.mock.calls[0]);
    expect(h['content-type']).toBe('application/json');
    expect(h['x-tenant-id']).toBe('basicfit');
    expect(h['x-contract-version']).toBe('0');
  });

  it('uses the configured tenant', async () => {
    const f = vi.fn(async () => json({}));
    await make(f, { tenantId: 'acme' }).getSubscription().catch(() => {});
    expect(headersOf(f.mock.calls[0])['x-tenant-id']).toBe('acme');
  });

  it('attaches the bearer token after sign-in, and NOT on the requestCode / signInWithCode requests themselves', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ resendAfter: 180 }, 202)) // requestCode
      .mockResolvedValueOnce(json(sessionBody())) // signInWithCode
      .mockResolvedValueOnce(json(ACCOUNT)); // getAccount
    const b = make(f);
    await b.requestCode('a@b.c');
    await b.signInWithCode('a@b.c', '000123');
    await b.getAccount();
    expect(headersOf(f.mock.calls[0]).authorization).toBeUndefined();
    expect(headersOf(f.mock.calls[1]).authorization).toBeUndefined();
    expect(headersOf(f.mock.calls[2]).authorization).toBe('Bearer t-1');
  });

  it('persists the session under the named key and exposes it via getSession()', async () => {
    const f = vi.fn(async () => json(sessionBody()));
    const b = make(f);
    await b.signInWithCode('a@b.c', '000123');
    expect(b.getSession()).toMatchObject({ token: 't-1' });
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY))).toMatchObject({ token: 't-1' });
  });
});

describe('routes (each must exist in contract/openapi.yaml — see the scan below)', () => {
  const table = [
    ['requestCode', ['a@b.c', 'es'], 'POST', '/v1/account/codes'],
    ['signInWithCode', ['a@b.c', '000123'], 'POST', '/v1/account/session'],
    ['restoreAccount', ['000123'], 'POST', '/v1/account/restore'],
    ['getAccount', [], 'GET', '/v1/account'],
    ['getCreditBalance', [], 'GET', '/v1/credits'],
    ['startCheckout', [{ packId: 'pack' }], 'POST', '/v1/credits/checkout'],
    ['getSubscription', [], 'GET', '/v1/subscription'],
    ['startSubscriptionCheckout', [{ plan: 'plus', locale: 'es', consent: { version: '1', accepted: true } }], 'POST', '/v1/subscription/checkout'],
    ['openSubscriptionPortal', [], 'POST', '/v1/subscription/portal'],
    ['submitWithdrawal', [{ purchaseRef: 'x' }], 'POST', '/v1/withdrawals'],
    ['startGeneration', [{}], 'POST', '/v1/generations'],
    ['getGeneration', ['job 1'], 'GET', '/v1/generations/job%201'],
    ['setSyncEnabled', [true], 'PUT', '/v1/sync/enabled'],
    ['fetchSnapshot', [], 'GET', '/v1/sync'],
    ['listDevices', [], 'GET', '/v1/devices'],
    ['claimDevice', ['000123'], 'POST', '/v1/devices/claim'],
    ['revokeDevice', ['dev 1/x'], 'DELETE', '/v1/devices/dev%201%2Fx'],
  ];

  it.each(table)('%s → %s %s', async (method, args, verb, route) => {
    const f = vi.fn(async () => json({ token: 't', expiresAt: future() }));
    await make(f)[method](...args).catch(() => {});
    const [url, init] = f.mock.calls[0];
    expect(init.method ?? 'GET').toBe(verb);
    expect(new URL(url).pathname).toBe(route);
    expect(url.startsWith(BASE)).toBe(true);
  });

  it('pushSnapshot is PUT /v1/sync with If-Match', async () => {
    const f = vi.fn(async () => json({}));
    await make(f).pushSnapshot({ formatVersion: 1 }, '"7"').catch(() => {});
    expect(f.mock.calls[0][1].method).toBe('PUT');
    expect(headersOf(f.mock.calls[0])['if-match']).toBe('"7"');
  });

  it('every /v1 route literal in HttpBackend.js exists in contract/openapi.yaml', () => {
    const src = fs.readFileSync(path.join(HERE, 'HttpBackend.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const used = [...src.matchAll(/(\/v1\/[A-Za-z0-9_/${}().,-]*)/g)]
      .map((m) => m[1].replace(/\$\{[^}]*\}/g, '{}').replace(/[)`'"].*$/, '').replace(/\/+$/, ''))
      .filter((p) => p.length > 3);
    const normalise = (p) => p.replace(/\{[^}]*\}/g, '{}');
    const declared = new Set(Object.keys(loadOpenApi().paths).map(normalise));
    const missing = [...new Set(used.map(normalise))].filter((p) => !declared.has(p));
    expect(missing).toEqual([]);
    expect(used.length).toBeGreaterThan(8);
  });
});

describe('errors (AC15)', () => {
  it('maps a contract error body to a typed BackendError', async () => {
    const f = vi.fn(async () => json({ code: 'no_credits', message: 'buy some', retryable: false }, 402));
    const err = await make(f).startGeneration({}).catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err).toMatchObject({ code: 'no_credits', message: 'buy some' });
  });

  it('a non-JSON error body becomes `internal`', async () => {
    const f = vi.fn(async () => new Response('<html>oops</html>', { status: 500 }));
    const err = await make(f).getAccount().catch((e) => e);
    expect(err).toMatchObject({ code: 'internal' });
  });

  it('a network failure is backend_unavailable — never a raw TypeError', async () => {
    const f = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const err = await make(f).getSubscription().catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err).toMatchObject({ code: 'backend_unavailable', retryable: true });
  });

  it('HTTP 401 becomes session_expired AND clears the stored session', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json(sessionBody()))
      .mockResolvedValueOnce(json({ code: 'unauthorized', message: 'no' }, 401));
    const b = make(f);
    await b.signInWithCode('a@b.c', '000123');
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
    const err = await b.getAccount().catch((e) => e);
    expect(err).toMatchObject({ code: 'session_expired' });
    expect(b.getSession()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('a 204 resolves to undefined', async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    await expect(make(f).setSyncEnabled(false)).resolves.toBeUndefined();
  });

  it('signOut always clears the local session, even when the request fails', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json(sessionBody()))
      .mockRejectedValueOnce(new TypeError('offline'));
    const b = make(f);
    await b.signInWithCode('a@b.c', '000123');
    await b.signOut().catch(() => {});
    expect(b.getSession()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});

describe('scope (D4)', () => {
  it('has NO club-equipment method — the report path stays reportOutbox/reportFlush', () => {
    const b = make(vi.fn());
    expect('submitClubEquipmentReport' in b).toBe(false);
    expect('drainClubEquipmentOutbox' in b).toBe(false);
  });

  it('is remote', () => {
    expect(make(vi.fn()).isRemote).toBe(true);
  });
});

// ── account-codes-client (tech-plan.md): the code flow, D6 carve-out, D7 ───────

const bodyOf = (call) => JSON.parse(call[1].body);
const stored = () => JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY));
/** A backend already holding a session whose account is `account`. */
function signedIn(fetchImpl, account = ACCOUNT) {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token: 't-1', expiresAt: future(), account }));
  return make(fetchImpl);
}

describe('password methods are gone (AC13)', () => {
  it('has no signUp / signIn', () => {
    const b = make(vi.fn());
    expect('signUp' in b).toBe(false);
    expect('signIn' in b).toBe(false);
  });

  it('has no requestRestoreCode — the restore code comes from requestCode (D17-A)', () => {
    expect('requestRestoreCode' in make(vi.fn())).toBe(false);
  });

  it('BackendClient types the three code methods and drops the password ones', () => {
    const ts = fs.readFileSync(path.join(HERE, 'types.d.ts'), 'utf8');
    expect(ts).toMatch(/requestCode\(email: string, locale\?: string\): Promise<\{\s*resendAfter: number\s*\}>/);
    expect(ts).toMatch(/signInWithCode\(email: string, code: string\): Promise<\{\s*session: Session;\s*created: boolean\s*\}>/);
    expect(ts).toMatch(/restoreAccount\(code: string\): Promise<Account>/);
    expect(ts).not.toMatch(/signUp|signIn\(/);
  });
});

describe('requestCode (AC14)', () => {
  it('POSTs /v1/account/codes with {email, locale}, no Authorization, resolves {resendAfter}', async () => {
    const f = vi.fn(async () => json({ resendAfter: 180 }, 202));
    const out = await make(f).requestCode('a@b.c', 'es');
    expect(out).toEqual({ resendAfter: 180 });
    const [url, init] = f.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(new URL(url).pathname).toBe('/v1/account/codes');
    expect(bodyOf(f.mock.calls[0])).toEqual({ email: 'a@b.c', locale: 'es' });
    expect(headersOf(f.mock.calls[0]).authorization).toBeUndefined();
  });

  it('omits locale from the body when it is undefined', async () => {
    const f = vi.fn(async () => json({ resendAfter: 180 }, 202));
    await make(f).requestCode('a@b.c');
    expect(bodyOf(f.mock.calls[0])).toEqual({ email: 'a@b.c' });
    expect(Object.keys(bodyOf(f.mock.calls[0]))).not.toContain('locale');
  });

  it('writes nothing to storage and leaves a stored session alone', async () => {
    const f = vi.fn(async () => json({ resendAfter: 180 }, 202));
    const b = signedIn(f);
    const before = localStorage.getItem(SESSION_STORAGE_KEY);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    await b.requestCode('a@b.c');
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBe(before);
  });
});

describe('signInWithCode (AC15)', () => {
  it('POSTs {email, code}, no Authorization, with the code verbatim ("000123" keeps its zeros)', async () => {
    const f = vi.fn(async () => json(sessionBody()));
    await make(f).signInWithCode('a@b.c', '000123');
    const [url, init] = f.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(new URL(url).pathname).toBe('/v1/account/session');
    expect(bodyOf(f.mock.calls[0])).toEqual({ email: 'a@b.c', code: '000123' });
    expect(typeof bodyOf(f.mock.calls[0]).code).toBe('string');
    expect(headersOf(f.mock.calls[0]).authorization).toBeUndefined();
  });

  it('200 resolves created:false and 201 resolves created:true; the Session is stored and returned by getSession()', async () => {
    const existing = make(vi.fn(async () => json(sessionBody(), 200)));
    const r1 = await existing.signInWithCode('a@b.c', '000123');
    expect(r1.created).toBe(false);
    expect(r1.session).toMatchObject({ token: 't-1', account: { email: 'a@b.c' } });
    expect(existing.getSession()).toEqual(r1.session);

    localStorage.clear();
    const fresh = make(vi.fn(async () => json(sessionBody({ token: 't-2' }), 201)));
    const r2 = await fresh.signInWithCode('a@b.c', '000123');
    expect(r2.created).toBe(true);
    expect(stored()).toMatchObject({ token: 't-2' });
    expect(fresh.getSession()).toMatchObject({ token: 't-2' });
  });

  it('a scheduled account signs in normally and its deletionScheduledFor is persisted', async () => {
    const b = make(vi.fn(async () => json(sessionBody({ account: SCHEDULED }))));
    const { session, created } = await b.signInWithCode('a@b.c', '000123');
    expect(created).toBe(false);
    expect(session.account.deletionScheduledFor).toBe(SCHEDULED.deletionScheduledFor);
    expect(stored().account.deletionScheduledFor).toBe(SCHEDULED.deletionScheduledFor);
  });
});

describe('invalid_code keeps the session (AC16, AC21, D6 amendment)', () => {
  const bad = () => json({ code: 'invalid_code', message: 'wrong or expired', retryable: false }, 401);

  it('signInWithCode rejects invalid_code, writes no session and never maps it to session_expired', async () => {
    const err = await make(vi.fn(async () => bad())).signInWithCode('a@b.c', '000000').catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err).toMatchObject({ code: 'invalid_code', retryable: false });
    expect(shouldDegradeSilently(err)).toBe(false);
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('signInWithCode with a stored session does not clear it on invalid_code', async () => {
    const b = signedIn(vi.fn(async () => bad()));
    await expect(b.signInWithCode('a@b.c', '000000')).rejects.toMatchObject({ code: 'invalid_code' });
    expect(b.getSession()).toMatchObject({ token: 't-1' });
    expect(stored()).toMatchObject({ token: 't-1' });
  });

  it('restoreAccount (authenticated 401) rejects invalid_code, keeps the in-memory and stored session', async () => {
    const b = signedIn(vi.fn(async () => bad()), SCHEDULED);
    const err = await b.restoreAccount('000000').catch((e) => e);
    expect(err).toMatchObject({ code: 'invalid_code', retryable: false });
    expect(err.code).not.toBe('session_expired');
    expect(shouldDegradeSilently(err)).toBe(false);
    expect(b.getSession()).toMatchObject({ token: 't-1' });
    expect(stored().account.deletionScheduledFor).toBe(SCHEDULED.deletionScheduledFor);
  });

  it.each([['unauthorized'], ['session_expired']])('every other authenticated 401 (%s) still clears the session and rejects session_expired', async (code) => {
    const b = signedIn(vi.fn(async () => json({ code, message: 'no' }, 401)));
    await expect(b.getAccount()).rejects.toMatchObject({ code: 'session_expired' });
    expect(b.getSession()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('the carve-out is by body code, not status: a 401 with no code on an authenticated call still clears', async () => {
    const b = signedIn(vi.fn(async () => new Response('<html/>', { status: 401 })));
    await expect(b.getAccount()).rejects.toMatchObject({ code: 'session_expired' });
    expect(b.getSession()).toBeNull();
  });
});

describe('rate limits and provider errors (AC17)', () => {
  const limited = (retryAfter = 120) => json({ code: 'rate_limited', message: 'slow', retryable: true, details: { retryAfter } }, 429);

  it.each([
    ['requestCode', (b) => b.requestCode('a@b.c')],
    ['signInWithCode', (b) => b.signInWithCode('a@b.c', '000123')],
    ['restoreAccount', (b) => b.restoreAccount('000123')],
  ])('%s: 429 rejects rate_limited, retryable, details.retryAfter preserved', async (_n, call) => {
    const err = await call(signedIn(vi.fn(async () => limited(77)))).catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err).toMatchObject({ code: 'rate_limited', retryable: true, details: { retryAfter: 77 } });
    expect(retryAfterSeconds(err)).toBe(77);
  });

  it('a rate-limited restoreAccount leaves the session intact', async () => {
    const b = signedIn(vi.fn(async () => limited()), SCHEDULED);
    await b.restoreAccount('000123').catch(() => {});
    expect(b.getSession()).toMatchObject({ token: 't-1' });
    expect(stored().account.deletionScheduledFor).toBeDefined();
  });

  it('provider_unavailable (503) from requestCode rejects unchanged and retryable — not backend_unavailable', async () => {
    const f = vi.fn(async () => json({ code: 'provider_unavailable', message: 'mail down', retryable: true }, 503));
    const err = await make(f).requestCode('a@b.c').catch((e) => e);
    expect(err).toMatchObject({ code: 'provider_unavailable', retryable: true });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('retries nothing: one request per call, even on 429 and 500', async () => {
    for (const res of [limited(), json({ code: 'internal', message: 'x', retryable: true }, 500)]) {
      const f = vi.fn(async () => res.clone());
      await make(f).requestCode('a@b.c').catch(() => {});
      expect(f).toHaveBeenCalledTimes(1);
    }
  });
});

describe('deleteAccount keeps the session (AC18, D7)', () => {
  const DELETED = { deletedWithin: '16d' };

  it('DELETE /v1/account → 202 keeps the session and a best-effort GET writes deletionScheduledFor into it', async () => {
    const f = vi.fn().mockResolvedValueOnce(json(DELETED, 202)).mockResolvedValueOnce(json(SCHEDULED));
    const b = signedIn(f);
    const out = await b.deleteAccount();
    expect(out).toEqual(DELETED);
    expect(f.mock.calls[0][1].method).toBe('DELETE');
    expect(new URL(f.mock.calls[0][0]).pathname).toBe('/v1/account');
    expect(f.mock.calls[1][1].method ?? 'GET').toBe('GET');
    expect(new URL(f.mock.calls[1][0]).pathname).toBe('/v1/account');
    expect(b.getSession()).toMatchObject({ token: 't-1', account: { deletionScheduledFor: SCHEDULED.deletionScheduledFor } });
    expect(stored().account.deletionScheduledFor).toBe(SCHEDULED.deletionScheduledFor);
  });

  it('returns the 202 body even when the follow-up GET fails (network or 500), session kept', async () => {
    for (const second of [() => Promise.reject(new TypeError('offline')), () => Promise.resolve(json({ code: 'internal', message: 'x', retryable: true }, 500))]) {
      localStorage.clear();
      const f = vi.fn().mockResolvedValueOnce(json(DELETED, 202)).mockImplementationOnce(second);
      const b = signedIn(f);
      await expect(b.deleteAccount()).resolves.toEqual(DELETED);
      expect(b.getSession()).toMatchObject({ token: 't-1' });
      expect(stored()).toMatchObject({ token: 't-1' });
    }
  });

  it('a network failure on the DELETE keeps the session (it was not deleted) and rejects backend_unavailable', async () => {
    const b = signedIn(vi.fn().mockRejectedValueOnce(new TypeError('offline')));
    await expect(b.deleteAccount()).rejects.toMatchObject({ code: 'backend_unavailable' });
    expect(b.getSession()).toMatchObject({ token: 't-1' });
  });

  it('a non-401 error on the DELETE keeps the session', async () => {
    const b = signedIn(vi.fn(async () => json({ code: 'internal', message: 'x', retryable: true }, 500)));
    await expect(b.deleteAccount()).rejects.toMatchObject({ code: 'internal' });
    expect(b.getSession()).toMatchObject({ token: 't-1' });
  });

  it('a 401 on the DELETE clears the session through the existing rule', async () => {
    const b = signedIn(vi.fn(async () => json({ code: 'unauthorized', message: 'no' }, 401)));
    await expect(b.deleteAccount()).rejects.toMatchObject({ code: 'session_expired' });
    expect(b.getSession()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});

describe('restoreAccount (AC19)', () => {
  it('POSTs /v1/account/restore with the Bearer and body {code} only (verbatim string, no email)', async () => {
    const f = vi.fn(async () => json(ACCOUNT));
    await signedIn(f, SCHEDULED).restoreAccount('000123');
    const [url, init] = f.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(new URL(url).pathname).toBe('/v1/account/restore');
    expect(headersOf(f.mock.calls[0]).authorization).toBe('Bearer t-1');
    expect(bodyOf(f.mock.calls[0])).toEqual({ code: '000123' });
  });

  it('200 resolves the Account and writes it through (token and expiresAt untouched, deletionScheduledFor gone)', async () => {
    const b = signedIn(vi.fn(async () => json(ACCOUNT)), SCHEDULED);
    const expiresAt = b.getSession().expiresAt;
    await expect(b.restoreAccount('000123')).resolves.toEqual(ACCOUNT);
    expect(b.getSession().account).toEqual(ACCOUNT);
    expect(b.getSession().account).not.toHaveProperty('deletionScheduledFor');
    expect(stored()).toMatchObject({ token: 't-1', expiresAt, account: ACCOUNT });
    expect(stored().account).not.toHaveProperty('deletionScheduledFor');
  });

  it('401 unauthorized / session_expired clears the session and rejects session_expired', async () => {
    for (const code of ['unauthorized', 'session_expired']) {
      const b = signedIn(vi.fn(async () => json({ code, message: 'no' }, 401)), SCHEDULED);
      await expect(b.restoreAccount('000123')).rejects.toMatchObject({ code: 'session_expired' });
      expect(b.getSession()).toBeNull();
    }
  });

  it('400 rejects invalid_request and keeps the session', async () => {
    const b = signedIn(vi.fn(async () => json({ code: 'invalid_request', message: 'bad body' }, 400)), SCHEDULED);
    await expect(b.restoreAccount('12345')).rejects.toMatchObject({ code: 'invalid_request' });
    expect(b.getSession()).toMatchObject({ token: 't-1' });
  });

  it('with no stored session the request goes out without Authorization and the 401 rejects session_expired', async () => {
    const f = vi.fn(async () => json({ code: 'unauthorized', message: 'no' }, 401));
    const b = make(f);
    await expect(b.restoreAccount('000123')).rejects.toMatchObject({ code: 'session_expired' });
    expect(f).toHaveBeenCalledTimes(1);
    expect(headersOf(f.mock.calls[0]).authorization).toBeUndefined();
  });

  it('does not request a code by itself', async () => {
    const f = vi.fn(async () => json(ACCOUNT));
    await signedIn(f, SCHEDULED).restoreAccount('000123');
    expect(f.mock.calls.map((c) => new URL(c[0]).pathname)).toEqual(['/v1/account/restore']);
  });
});

describe('getAccount writes through to the stored session (AC20)', () => {
  it('refreshes session.account (token and expiresAt untouched) so deletionScheduledFor follows the server', async () => {
    const b = signedIn(vi.fn(async () => json(SCHEDULED)));
    const expiresAt = b.getSession().expiresAt;
    await b.getAccount();
    expect(b.getSession()).toMatchObject({ token: 't-1', expiresAt, account: { deletionScheduledFor: SCHEDULED.deletionScheduledFor } });
    expect(stored()).toMatchObject({ token: 't-1', expiresAt });
    expect(stored().account.deletionScheduledFor).toBe(SCHEDULED.deletionScheduledFor);
  });

  it('with no stored session it writes nothing', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const b = make(vi.fn(async () => json(ACCOUNT)));
    await expect(b.getAccount()).resolves.toEqual(ACCOUNT);
    expect(setItem).not.toHaveBeenCalled();
    expect(b.getSession()).toBeNull();
  });
});

describe('account_deletion_pending (AC21)', () => {
  it('keeps the session, rejects account_deletion_pending (non-retryable) and degrades silently', async () => {
    const b = signedIn(vi.fn(async () => json({ code: 'account_deletion_pending', message: 'pending', retryable: false }, 403)), SCHEDULED);
    const err = await b.getCreditBalance().catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err).toMatchObject({ code: 'account_deletion_pending', retryable: false });
    expect(shouldDegradeSilently(err)).toBe(true);
    expect(b.getSession()).toMatchObject({ token: 't-1' });
    expect(stored()).toMatchObject({ token: 't-1' });
  });
});

describe('contract major (AC24)', () => {
  it('CONTRACT_MAJOR is the major of openapi.yaml info.version, and every request — restore included — sends it', async () => {
    expect(CONTRACT_MAJOR).toBe(String(loadOpenApi().info.version).split('.')[0]);
    expect(CONTRACT_MAJOR).toBe('0');
    const f = vi.fn(async () => json(ACCOUNT));
    const b = signedIn(f, SCHEDULED);
    await b.restoreAccount('000123');
    await b.requestCode('a@b.c');
    for (const call of f.mock.calls) expect(headersOf(call)['x-contract-version']).toBe('0');
  });
});

describe('the seam logs nothing (AC26)', () => {
  it('no console output and no stored value leaks the email, code or token beyond the session key', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ resendAfter: 180 }, 202))
      .mockResolvedValueOnce(json({ code: 'invalid_code', message: 'x' }, 401))
      .mockResolvedValueOnce(json(sessionBody({ account: SCHEDULED }), 201))
      .mockResolvedValueOnce(json(ACCOUNT));
    const b = make(f);
    await b.requestCode('a@b.c');
    await b.signInWithCode('a@b.c', '111111').catch(() => {});
    await b.signInWithCode('a@b.c', '000123');
    await b.restoreAccount('000123').catch(() => {});
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    const keys = Object.keys(localStorage);
    expect(keys).toEqual([SESSION_STORAGE_KEY]);
  });
});

describe('restore-code flow through the seam (AC27, D17-A)', () => {
  it('requestCode(session email) then restoreAccount: a wrong code keeps the session, the right one clears deletionScheduledFor', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ resendAfter: 180 }, 202))
      .mockResolvedValueOnce(json({ code: 'invalid_code', message: 'wrong' }, 401))
      .mockResolvedValueOnce(json(ACCOUNT));
    const b = signedIn(f, SCHEDULED);
    expect(b.getSession().account.deletionScheduledFor).toBeDefined();

    await expect(b.requestCode(b.getSession().account.email, 'es')).resolves.toEqual({ resendAfter: 180 });
    expect(bodyOf(f.mock.calls[0])).toEqual({ email: 'a@b.c', locale: 'es' });
    expect(headersOf(f.mock.calls[0]).authorization).toBeUndefined();

    await expect(b.restoreAccount('999999')).rejects.toMatchObject({ code: 'invalid_code' });
    expect(b.getSession()).toMatchObject({ token: 't-1', account: { deletionScheduledFor: SCHEDULED.deletionScheduledFor } });

    await expect(b.restoreAccount('000123')).resolves.toEqual(ACCOUNT);
    expect(b.getSession().account).not.toHaveProperty('deletionScheduledFor');
    expect(stored().account).not.toHaveProperty('deletionScheduledFor');
    expect(f.mock.calls.map((c) => new URL(c[0]).pathname)).toEqual(['/v1/account/codes', '/v1/account/restore', '/v1/account/restore']);
  });
});

// ── account-and-devices-ui (tech-plan §2.1): the three device methods ─────────

const DEVICE = { deviceId: 'dev_1', platform: 'zepp-os', model: 'GTR 4', deviceName: 'Amazfit GTR 4', linkedAt: '2026-12-10T10:00:00.000Z', lastSeenAt: null };

describe('listDevices (accountui#AC2)', () => {
  it('GETs /v1/devices with the bearer token and resolves the `devices` array of the {devices} body', async () => {
    const f = vi.fn(async () => json({ devices: [DEVICE] }));
    const out = await signedIn(f).listDevices();
    expect(out).toEqual([DEVICE]);
    const [url, init] = f.mock.calls[0];
    expect(init.method ?? 'GET').toBe('GET');
    expect(new URL(url).pathname).toBe('/v1/devices');
    expect(headersOf(f.mock.calls[0]).authorization).toBe('Bearer t-1');
  });

  it('resolves an empty array when nothing is linked', async () => {
    const f = vi.fn(async () => json({ devices: [] }));
    await expect(signedIn(f).listDevices()).resolves.toEqual([]);
  });

  it('a 403 account_deletion_pending rejects with that code and keeps the session', async () => {
    const f = vi.fn(async () => json({ code: 'account_deletion_pending', message: 'x' }, 403));
    const b = signedIn(f, SCHEDULED);
    await expect(b.listDevices()).rejects.toMatchObject({ code: 'account_deletion_pending' });
    expect(b.getSession()).not.toBeNull();
  });

  it('a 501 not_implemented rejects as `not_implemented` and keeps the session (the Devices section then disappears, AC21)', async () => {
    const f = vi.fn(async () => json({ code: 'not_implemented', message: 'x' }, 501));
    const b = signedIn(f);
    await expect(b.listDevices()).rejects.toMatchObject({ code: 'not_implemented' });
    expect(b.getSession()).not.toBeNull();
  });
});

describe('claimDevice (accountui#AC3)', () => {
  it('POSTs {code} with the bearer token, the code verbatim as a STRING ("000123" keeps its zeros), and resolves the Device of the 201', async () => {
    const f = vi.fn(async () => json(DEVICE, 201));
    const out = await signedIn(f).claimDevice('000123');
    expect(out).toEqual(DEVICE);
    const [url, init] = f.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(new URL(url).pathname).toBe('/v1/devices/claim');
    expect(bodyOf(f.mock.calls[0])).toEqual({ code: '000123' });
    expect(typeof bodyOf(f.mock.calls[0]).code).toBe('string');
    expect(headersOf(f.mock.calls[0]).authorization).toBe('Bearer t-1');
  });

  it.each([
    ['invalid_pairing_code', 400],
    ['plus_required', 402],
    ['account_deletion_pending', 403],
    ['sync_not_enabled', 409],
    ['rate_limited', 429],
  ])('%s (HTTP %i) rejects with that code, keeps the session, and preserves details.retryAfter', async (code, status) => {
    const f = vi.fn(async () => json({ code, message: 'x', details: { retryAfter: 42 } }, status));
    const b = signedIn(f);
    const err = await b.claimDevice('123456').catch((e) => e);
    expect(err).toBeInstanceOf(BackendError);
    expect(err).toMatchObject({ code, details: { retryAfter: 42 } });
    expect(retryAfterSeconds(err)).toBe(42);
    expect(b.getSession()).toMatchObject({ token: 't-1' });
    expect(stored()).toMatchObject({ token: 't-1' });
  });

  it('a 401 follows the dead-token rule: session cleared, rejects session_expired', async () => {
    const f = vi.fn(async () => json({ code: 'unauthorized', message: 'x' }, 401));
    const b = signedIn(f);
    await expect(b.claimDevice('123456')).rejects.toMatchObject({ code: 'session_expired' });
    expect(b.getSession()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});

describe('revokeDevice (accountui#AC4)', () => {
  it('DELETEs /v1/devices/{deviceId} with the id percent-escaped, bearer attached, and resolves undefined on 204', async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    await expect(signedIn(f).revokeDevice('dev 1/x')).resolves.toBeUndefined();
    const [url, init] = f.mock.calls[0];
    expect(init.method).toBe('DELETE');
    expect(new URL(url).pathname).toBe('/v1/devices/dev%201%2Fx');
    expect(headersOf(f.mock.calls[0]).authorization).toBe('Bearer t-1');
  });

  it('a 204 for an unknown id is success (idempotent)', async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    await expect(signedIn(f).revokeDevice('never-existed')).resolves.toBeUndefined();
  });

  it('a 401 clears the session (dead token) like every authenticated call', async () => {
    const f = vi.fn(async () => json({ code: 'unauthorized', message: 'x' }, 401));
    const b = signedIn(f);
    await expect(b.revokeDevice('dev_1')).rejects.toMatchObject({ code: 'session_expired' });
    expect(b.getSession()).toBeNull();
  });
});

describe('BackendClient types the device methods and re-exports Device from the contract (accountui#AC1)', () => {
  it('declares listDevices / claimDevice / revokeDevice and never copies the Device shape', () => {
    const ts = fs.readFileSync(path.join(HERE, 'types.d.ts'), 'utf8');
    expect(ts).toMatch(/listDevices\(\): Promise<Device\[\]>/);
    expect(ts).toMatch(/claimDevice\(code: string\): Promise<Device>/);
    expect(ts).toMatch(/revokeDevice\(deviceId: string\): Promise<void>/);
    const contractTypes = "from '\\.\\./\\.\\./\\.\\./\\.\\./contract/types'";
    expect(ts).toMatch(new RegExp(`import type \\{[^}]*\\bDevice\\b[^}]*\\} ${contractTypes}`));
    expect(ts).toMatch(new RegExp(`export type \\{[^}]*\\bDevice\\b[^}]*\\} ${contractTypes}`));
    expect(ts).not.toMatch(/interface Device\b/);
  });
});
