// @vitest-environment node
import { describe, it, expect } from 'vitest';
import Ajv from 'ajv';
import { read, loadOpenApi, resolvePointer } from './helpers.mjs';

/**
 * account-codes-client AC1–AC12 (tech-plan.md) — contract v0.5.0, passwordless
 * email-code accounts. The text is checked against what the backend answers as
 * built (backend src/_shared/accountSchema.ts, src/functions/account/handler.ts):
 * codes/status/patterns here must stay identical to it.
 */

const doc = () => loadOpenApi();
const op = (path, method) => doc().paths?.[path]?.[method];
const schema = (name) => doc().components.schemas[name];
const resolve = (s) => (s && s.$ref ? resolvePointer(doc(), s.$ref) : s);
const bodySchema = (o) => resolve(o.requestBody?.content?.['application/json']?.schema);
const okSchema = (o, status) => resolve(resolve(o.responses[status])?.content?.['application/json']?.schema ?? resolve(o.responses[status])?.content?.['application/json']?.schema);
const securityNames = (o) => (o.security ?? doc().security).flatMap((req) => Object.keys(req));
const validator = (name) => new Ajv({ strict: false, allErrors: true, validateFormats: false }).compile(schema(name));

/** The whole errors.md table row of `code`. */
function errorsRow(code) {
  const m = read('contract', 'errors.md').match(new RegExp('^\\|\\s*`' + code + '`\\s*\\|.*$', 'm'));
  return m ? m[0] : '';
}
const rules = () => read('contract', 'errors.md').split('## Rules')[1] ?? '';
const rule = (n) => rules().split('\n').find((l) => l.startsWith(`${n}. `)) ?? '';

describe('version and changelog (AC1)', () => {
  it('openapi.yaml info.version is 0.6.1 and types.d.ts says v0.6.1', () => {
    expect(doc().info.version).toBe('0.6.1');
    expect(read('contract', 'types.d.ts').slice(0, 300)).toContain('v0.6.1');
  });

  it('CHANGELOG has a dated 0.5.0 entry ahead of 0.4.0 that never mentions session-core in its heading', () => {
    const log = read('contract', 'CHANGELOG.md');
    const heading = log.match(/^## 0\.5\.0 — (\d{4}-\d{2}-\d{2}) — passwordless email-code accounts$/m);
    expect(heading, 'heading "## 0.5.0 — <date> — passwordless email-code accounts"').not.toBeNull();
    expect(heading[1] >= '2026-12-15').toBe(true);
    expect(heading[0]).not.toMatch(/session-core/);
    expect(log.indexOf(heading[0])).toBeLessThan(log.indexOf('## 0.4.0'));
  });

  it('the 0.5.0 entry lists every changed row, the order of change and the deployment order', () => {
    const log = read('contract', 'CHANGELOG.md');
    const start = log.search(/^## 0\.5\.0 /m);
    const rest = log.slice(start + 1);
    const entry = rest.slice(0, rest.search(/^## /m));
    for (const topic of [
      /POST \/v1\/account\/codes/,
      /POST \/v1\/account\/session/,
      /POST \/v1\/account\/restore/,
      /POST \/v1\/account\b(?!\/)[^\n]*(removed|gone|dropped)/i,
      /RestoreRequest/,
      /CodeRequest/,
      /SessionRequest/,
      /SignUpRequest/,
      /SignInRequest/,
      /deletionScheduledFor/,
      /16d/,
      /invalid_code/,
      /account_deletion_pending/,
      /not emitted|never emit/i,
      /subtree pull/,
      /deploy/i,
    ]) {
      expect(entry, String(topic)).toMatch(topic);
    }
  });
});

describe('password endpoint and schemas are gone (AC2)', () => {
  it('/v1/account keeps get and delete only', () => {
    const item = doc().paths['/v1/account'];
    expect(Object.keys(item).filter((k) => ['get', 'post', 'put', 'patch', 'delete'].includes(k)).sort()).toEqual(['delete', 'get']);
  });

  it('no SignUpRequest, SignInRequest or password word remains in openapi.yaml', () => {
    const text = read('contract', 'openapi.yaml');
    expect(text).not.toMatch(/SignUpRequest|SignInRequest/);
    expect(text).not.toMatch(/\bpasswords?\b/i); // "passwordless" is fine
    expect(doc().components.schemas).not.toHaveProperty('SignUpRequest');
    expect(doc().components.schemas).not.toHaveProperty('SignInRequest');
  });

  it('the bearerAuth description names POST /v1/account/session only', () => {
    const d = doc().components.securitySchemes.bearerAuth.description;
    expect(d).toContain('POST /v1/account/session');
    expect(d).not.toMatch(/POST \/v1\/account(?![/\w])/);
  });
});

describe('POST /v1/account/codes (AC3)', () => {
  const o = () => op('/v1/account/codes', 'post');

  it('is public, takes a closed CodeRequest and answers 202 {resendAfter}, 400, 429, 503', () => {
    expect(o()).toBeDefined();
    expect(o().security).toEqual([]);
    const body = bodySchema(o());
    expect(body.required).toEqual(['email']);
    expect(body.additionalProperties).toBe(false);
    expect(Object.keys(body.properties).sort()).toEqual(['email', 'locale']);
    expect(body.properties.email.format).toBe('email');
    expect(Object.keys(o().responses).sort()).toEqual(['202', '400', '429', '503']);
    const accepted = okSchema(o(), '202');
    expect(accepted.required).toEqual(['resendAfter']);
    expect(accepted.properties.resendAfter.type).toBe('integer');
    expect(accepted.properties.resendAfter.example).toBe(180);
    for (const c of ['400', '429', '503']) expect(o().responses[c].$ref).toBe('#/components/responses/Error');
  });

  it('documents the locale rule: es/en/fr/nl/de translated; missing or unsupported gets the tenant first locale; only be (no template) gets English', () => {
    const d = bodySchema(o()).properties.locale.description;
    expect(d).toMatch(/BCP-47/);
    for (const l of ['es', 'en', 'fr', 'nl', 'de']) expect(d).toMatch(new RegExp(`\\b${l}\\b`));
    expect(d).toMatch(/\bbe\b/);
    expect(d).toMatch(/English/);
    expect(d).toMatch(/tenant/i);
    expect(d).toMatch(/first locale/i);
    expect(d).not.toMatch(/any other locale[^.]*English/i);
  });

  it('says the answer is the same with or without an account', () => {
    const text = `${o().summary ?? ''} ${o().description ?? ''}`;
    expect(text).toMatch(/whether or not|same answer|identical/i);
  });
});

describe('POST /v1/account/session (AC4)', () => {
  const o = () => op('/v1/account/session', 'post');

  it('is public, takes SessionRequest and answers 200 and 201 Session, 400, 401, 429', () => {
    expect(o().security).toEqual([]);
    const body = bodySchema(o());
    expect([...body.required].sort()).toEqual(['code', 'email']);
    expect(body.additionalProperties).toBe(false);
    expect(Object.keys(o().responses).sort()).toEqual(['200', '201', '400', '401', '429']);
    expect(o().responses['200'].$ref).toBe('#/components/responses/Session');
    expect(o().responses['201'].$ref).toBe('#/components/responses/Session');
  });

  it('the summary says the first valid code creates the account and a scheduled account signs in normally', () => {
    const text = `${o().summary ?? ''} ${o().description ?? ''}`;
    expect(text).toMatch(/creates the account|create(s|d) (an|the) account/i);
    expect(text).toMatch(/deletionScheduledFor/);
    expect(text).toMatch(/\b200\b/);
  });
});

describe('Account.deletionScheduledFor and the new wire types (AC5)', () => {
  it('is an optional date-time string on Account', () => {
    const a = schema('Account');
    expect(a.properties.deletionScheduledFor).toMatchObject({ type: 'string', format: 'date-time' });
    expect(a.required).not.toContain('deletionScheduledFor');
  });

  it('types.d.ts mirrors it and declares CodeRequest, SessionRequest, RestoreRequest, CodeRequestAccepted', () => {
    const ts = read('contract', 'types.d.ts');
    const block = (name) => (ts.match(new RegExp(`export interface ${name}\\s*\\{([\\s\\S]*?)\\n\\}`)) ?? [])[1];
    expect(block('Account')).toMatch(/deletionScheduledFor\?\s*:\s*string/);
    expect(block('CodeRequest')).toMatch(/email\s*:\s*string/);
    expect(block('CodeRequest')).toMatch(/locale\?\s*:\s*string/);
    expect(block('SessionRequest')).toMatch(/code\s*:\s*string/);
    expect(block('RestoreRequest')).toMatch(/code\s*:\s*string/);
    expect(block('RestoreRequest')).not.toMatch(/email/);
    expect(block('CodeRequestAccepted')).toMatch(/resendAfter\s*:\s*number/);
    expect(ts).not.toMatch(/SignUpRequest|SignInRequest/);
  });
});

describe('DELETE /v1/account and POST /v1/account/restore (AC6)', () => {
  it('DELETE answers 202 {deletedWithin} with example "16d" and documents grace, idempotence, restore', () => {
    const o = op('/v1/account', 'delete');
    const accepted = okSchema(o, '202');
    expect(accepted.required).toEqual(['deletedWithin']);
    expect(accepted.properties.deletedWithin.example).toBe('16d');
    const text = `${o.summary ?? ''} ${o.description ?? ''} ${resolve(o.responses['202']).description ?? ''}`;
    expect(text).toMatch(/15[- ]day/i);
    expect(text).toMatch(/idempotent/i);
    expect(text).toMatch(/restor/i);
  });

  it('restore is Bearer, requires a closed {code} body, and answers 200/400/401/429 with no 403', () => {
    const o = op('/v1/account/restore', 'post');
    expect(o).toBeDefined();
    expect(securityNames(o)).toEqual(['bearerAuth']);
    expect(o.requestBody.required).toBe(true);
    const body = bodySchema(o);
    expect(body.required).toEqual(['code']);
    expect(body.additionalProperties).toBe(false);
    expect(Object.keys(body.properties)).toEqual(['code']);
    expect(Object.keys(o.responses).sort()).toEqual(['200', '400', '401', '429']);
    expect(resolve(o.responses['200'].content['application/json'].schema)).toEqual(schema('Account'));
  });

  it('restore says it needs a fresh code requested via POST /v1/account/codes and documents the three 401 codes', () => {
    const o = op('/v1/account/restore', 'post');
    const text = `${o.summary ?? ''} ${o.description ?? ''} ${resolve(o.responses['401']).description ?? ''} ${resolve(o.responses['200']).description ?? ''}`;
    expect(text).toContain('/v1/account/codes');
    for (const c of ['unauthorized', 'session_expired', 'invalid_code']) expect(text).toContain(c);
    expect(text).toMatch(/deletionScheduledFor/);
  });
});

describe('error rows (AC7–AC10)', () => {
  it('invalid_code: 401, not retryable, both operations, every cause, never a session-gone signal', () => {
    const row = errorsRow('invalid_code');
    expect(row).toMatch(/\|\s*401\s*\|\s*no\s*\|/);
    expect(row).toContain('/v1/account/session');
    expect(row).toContain('/v1/account/restore');
    for (const cause of ['wrong', 'expired', 'used', 'superseded', 'exhausted', 'none requested']) expect(row, cause).toContain(cause);
    expect(row).toMatch(/not\b[^|]*degrade/i);
    expect(row).toMatch(/session/i);
  });

  it('invalid_code is in the Error.code enum and types.d.ts', () => {
    expect(schema('Error').properties.code.enum).toContain('invalid_code');
    expect(read('contract', 'types.d.ts')).toMatch(/'invalid_code'/);
  });

  it('invalid_credentials and email_in_use stay in all three lists, marked not emitted since 0.5.0', () => {
    for (const c of ['invalid_credentials', 'email_in_use']) {
      expect(errorsRow(c), c).toMatch(/not emitted since 0\.5\.0/i);
      expect(schema('Error').properties.code.enum).toContain(c);
      expect(read('contract', 'types.d.ts')).toContain(`'${c}'`);
    }
  });

  it('account_deletion_pending: 403, not retryable; keeps the session, degrades silently, offers restore, the watch keeps its queue', () => {
    const row = errorsRow('account_deletion_pending');
    expect(row).toMatch(/\|\s*403\s*\|\s*no\s*\|/);
    expect(row).toMatch(/session/i);
    expect(row).toMatch(/degrade silently/i);
    expect(row).toMatch(/restore/i);
    expect(row).toMatch(/watch/i);
    expect(row).toMatch(/upload queue/i);
    expect(schema('Error').properties.code.enum).toContain('account_deletion_pending');
    expect(read('contract', 'types.d.ts')).toMatch(/'account_deletion_pending'/);
  });

  it('rule 1 lists account_deletion_pending as degrade-silently; rule 5 keeps the queue on it and counts five codes', () => {
    expect(rule(1)).toContain('account_deletion_pending');
    const r5 = rule(5);
    expect(r5).toContain('account_deletion_pending');
    expect(r5).toMatch(/five codes/i);
    expect(r5).not.toMatch(/four codes/i);
    expect(r5).toMatch(/`unauthorized` on a device token[^.]*wipes/);
  });

  it('provider_unavailable is a foreground answer on POST /v1/account/codes', () => {
    const row = errorsRow('provider_unavailable');
    expect(row).toContain('/v1/account/codes');
    expect(row).toMatch(/try again shortly/i);
  });

  it('rate_limited says details.retryAfter is set on /codes, /session and /restore for every cause', () => {
    const row = errorsRow('rate_limited');
    for (const p of ['/codes', '/session', '/restore']) expect(row, p).toContain(p);
    expect(row).toContain('details.retryAfter');
    for (const cause of ['180', 'hour', 'daily', '00:00 UTC']) expect(row, cause).toContain(cause);
  });
});

describe('every other authenticated operation declares a 403 (AC9, D6)', () => {
  const MANAGEMENT = new Set(['get /v1/account', 'delete /v1/account', 'post /v1/account/restore', 'delete /v1/account/session']);
  const authenticated = Object.entries(doc().paths).flatMap(([p, item]) =>
    ['get', 'post', 'put', 'patch', 'delete']
      .filter((m) => item[m])
      .map((m) => ({ key: `${m} ${p}`, o: item[m] }))
      .filter(({ o }) => securityNames(o).some((s) => s === 'bearerAuth' || s === 'deviceAuth'))
  );

  it('finds the authenticated operations (guards the filter itself)', () => {
    expect(authenticated.length).toBeGreaterThan(15);
    for (const k of MANAGEMENT) expect(authenticated.map((a) => a.key), k).toContain(k);
  });

  it.each(authenticated.filter(({ key }) => !MANAGEMENT.has(key)).map(({ key, o }) => [key, o]))('%s declares 403', (_key, o) => {
    expect(o.responses['403'], 'responses.403').toBeDefined();
  });
});

describe('contract/README.md: 0.x rule, version guard and deployment order (AC11)', () => {
  const md = () => read('contract', 'README.md');

  it('says a breaking change bumps MINOR while the major is 0 and the client keeps sending X-Contract-Version: 0', () => {
    expect(md()).toMatch(/major is 0/i);
    expect(md()).toMatch(/breaking change[^.]*MINOR/i);
    expect(md()).toMatch(/X-Contract-Version: 0\b/);
  });

  it('says the guard compares the major (0, 0.4.0 and 0.5.0 all served) and compatibility is deployment order', () => {
    expect(md()).toMatch(/guard[^.]*major/i);
    for (const v of ['`0`', '`0.4.0`', '`0.5.0`']) expect(md(), v).toContain(v);
    expect(md()).toMatch(/deployment order|deploy(ed)? (the )?backend (first|before)/i);
  });
});

describe('request schemas are closed and the code is six digits (AC12)', () => {
  it('SessionRequest and RestoreRequest declare code.pattern exactly "^[0-9]{6}$" (the backend conformance test compares the string)', () => {
    expect(schema('SessionRequest').properties.code.pattern).toBe('^[0-9]{6}$');
    expect(schema('RestoreRequest').properties.code.pattern).toBe('^[0-9]{6}$');
  });

  it('the /v1/account* paths declare exactly the six operations the backend serves, no more', () => {
    const declared = Object.entries(doc().paths)
      .filter(([p]) => p.startsWith('/v1/account'))
      .flatMap(([p, ops]) => Object.keys(ops).filter((k) => ['get', 'post', 'put', 'patch', 'delete'].includes(k)).map((m) => `${m} ${p}`))
      .sort();
    expect(declared).toEqual(['delete /v1/account', 'delete /v1/account/session', 'get /v1/account', 'post /v1/account/codes', 'post /v1/account/restore', 'post /v1/account/session']);
  });

  it('CodeRequest rejects an extra field and a missing email', () => {
    const v = validator('CodeRequest');
    expect(v({ email: 'a@b.co' })).toBe(true);
    expect(v({ email: 'a@b.co', locale: 'es' })).toBe(true);
    expect(v({ email: 'a@b.co', extra: 1 })).toBe(false);
    expect(v({ locale: 'es' })).toBe(false);
  });

  it('SessionRequest accepts "000123" and rejects short, long, non-digit and numeric codes', () => {
    const v = validator('SessionRequest');
    expect(v({ email: 'a@b.co', code: '000123' })).toBe(true);
    for (const code of ['12345', '1234567', 'abcdef', 123456, '12 456']) expect(v({ email: 'a@b.co', code }), String(code)).toBe(false);
    expect(v({ code: '000123' })).toBe(false);
    expect(v({ email: 'a@b.co', code: '000123', x: 1 })).toBe(false);
  });

  it('RestoreRequest accepts {code:"000123"} only', () => {
    const v = validator('RestoreRequest');
    expect(v({ code: '000123' })).toBe(true);
    for (const bad of [{}, { code: '12345' }, { code: 123456 }, { code: '000123', email: 'a@b.c' }]) expect(v(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('root README "Optional backend" (AC25)', () => {
  it('says the real URL is the backend custom domain set at build time, and that restore needs an emailed code', () => {
    const md = read('README.md');
    const section = md.slice(md.indexOf('## Optional backend'));
    const text = section.slice(0, section.indexOf('\n## ', 5));
    expect(text).toMatch(/custom domain/i);
    expect(text).toMatch(/build time|at build/i);
    expect(text).toMatch(/0\.5\.0/);
    expect(text).toMatch(/restor[^.]*code/i);
  });
});
