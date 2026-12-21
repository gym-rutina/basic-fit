// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { read, loadOpenApi, resolvePointer, errorsMdCodes, typesErrorCodes } from './helpers.mjs';
import { DIFFICULTY_TOKENS } from '../../app/src/lib/difficulty.js';

/**
 * Contract 0.4.0 — the Zepp OS watch client (gym-rutina/amazfit,
 * feature watch-session-logger AC16/AC18). Pins what the watch and the backend
 * both build against: pairing without an account, a device token that only the
 * watch operations accept, and a session shape that stays the PWA's.
 */

const doc = () => loadOpenApi();
const op = (path, method) => doc().paths?.[path]?.[method];
const schema = (name) => doc().components.schemas[name];
const resolve = (s) => (s && s.$ref ? resolvePointer(doc(), s.$ref) : s);
const securityNames = (o) => (o.security ?? doc().security).flatMap((req) => Object.keys(req));

const WATCH_OPS = [
  ['/v1/watch/bundle', 'get'],
  ['/v1/watch/sessions', 'post'],
];
const PAIRING_OPS = [
  ['/v1/devices/pairings', 'post'],
  ['/v1/devices/pairings/{pairingId}/token', 'post'],
];
const ACCOUNT_DEVICE_OPS = [
  ['/v1/devices/claim', 'post'],
  ['/v1/devices', 'get'],
  ['/v1/devices/{deviceId}', 'delete'],
];

describe('watch + devices endpoints exist and are drafts', () => {
  it.each([...WATCH_OPS, ...PAIRING_OPS, ...ACCOUNT_DEVICE_OPS])('%s %s', (path, method) => {
    const o = op(path, method);
    expect(o, `${method.toUpperCase()} ${path}`).toBeDefined();
    expect(o['x-status']).toBe('draft');
  });
});

describe('who may call what (AC18)', () => {
  it('deviceAuth is a bearer scheme of its own, distinct from the account session', () => {
    const schemes = doc().components.securitySchemes;
    expect(schemes.deviceAuth).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(schemes.bearerAuth).toBeDefined();
  });

  it.each(WATCH_OPS)('%s %s accepts the device token and only the device token', (path, method) => {
    expect(securityNames(op(path, method))).toEqual(['deviceAuth']);
  });

  it.each(PAIRING_OPS)('%s %s needs no credential (the watch has none yet)', (path, method) => {
    expect(op(path, method).security).toEqual([]);
  });

  it.each(ACCOUNT_DEVICE_OPS)('%s %s needs the account session, never the device token', (path, method) => {
    const names = securityNames(op(path, method));
    expect(names).toContain('bearerAuth');
    expect(names).not.toContain('deviceAuth');
  });

  it('no operation outside the watch tag accepts deviceAuth', () => {
    const offenders = [];
    for (const [path, item] of Object.entries(doc().paths)) {
      for (const [method, o] of Object.entries(item)) {
        if (!o || typeof o !== 'object' || !o.responses) continue;
        if (!(o.tags || []).includes('watch') && securityNames(o).includes('deviceAuth')) offenders.push(`${method} ${path}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('pairing', () => {
  it('the pairing request has no field that could identify a person or the hardware', () => {
    const s = schema('PairingRequest');
    expect(s.additionalProperties).toBe(false);
    expect(Object.keys(s.properties).sort()).toEqual(['appVersion', 'deviceName', 'model', 'platform']);
  });

  it('the claim takes exactly a six-digit code', () => {
    const body = resolve(op('/v1/devices/claim', 'post').requestBody.content['application/json'].schema);
    expect(body.required).toEqual(['code']);
    expect(body.additionalProperties).toBe(false);
    const re = new RegExp(body.properties.code.pattern);
    expect(re.test('042917')).toBe(true);
    expect(re.test('42917')).toBe(false);
    expect(re.test('04291a')).toBe(false);
  });

  it('polling answers 202 pending, 200 with the credential, 410 otherwise', () => {
    const r = op('/v1/devices/pairings/{pairingId}/token', 'post').responses;
    expect(Object.keys(r)).toEqual(expect.arrayContaining(['200', '202', '410']));
    const cred = resolve(r['200'].content['application/json'].schema);
    expect(cred.required).toEqual(expect.arrayContaining(['deviceToken', 'device']));
  });
});

describe('error codes (AC16)', () => {
  it.each([
    ['invalid_pairing_code', '400'],
    ['pairing_expired', '410'],
  ])('%s is in errors.md (HTTP %s), types.d.ts and the wire enum', (code, http) => {
    expect(errorsMdCodes().get(code)).toContain(http);
    expect(typesErrorCodes().has(code)).toBe(true);
    expect(schema('Error').properties.code.enum).toContain(code);
  });

  it('errors.md states how the watch reads unauthorized and which codes keep its queue', () => {
    const rules = read('contract', 'errors.md').split('## Rules')[1];
    expect(rules).toMatch(/gym-rutina\/amazfit/);
    for (const code of ['unauthorized', 'plus_required', 'sync_not_enabled', 'no_snapshot', 'account_deletion_pending']) expect(rules).toContain(code);
  });

  it('rule 5: account_deletion_pending KEEPS the upload queue; only unauthorized wipes it (account-codes-client AC9, D6/D16)', () => {
    const rule5 = read('contract', 'errors.md').split('## Rules')[1].split('\n').find((l) => l.startsWith('5. '));
    const sentences = rule5.split(/(?<=\.)\s+/);
    const withPending = sentences.filter((s) => s.includes('account_deletion_pending'));
    expect(withPending.length).toBeGreaterThan(0);
    for (const s of withPending) {
      expect(s).toMatch(/keep/i);
      expect(s).not.toMatch(/wipe/i);
    }
    expect(sentences.find((s) => s.includes('`unauthorized`'))).toMatch(/wipe/i);
  });
});

describe('the watch session stays the PWA session', () => {
  it('is closed (no device id, no token can ride along) and marks its source', () => {
    const s = schema('WatchSession');
    expect(s.additionalProperties).toBe(false);
    expect(s.properties.source.enum).toEqual(['watch']);
    for (const banned of ['deviceId', 'deviceToken', 'accountId', 'token']) expect(s.properties).not.toHaveProperty(banned);
  });

  it('carries the PWA session fields plus heartRate and durationSec', () => {
    const fields = Object.keys(schema('WatchSession').properties);
    expect(fields).toEqual(
      expect.arrayContaining(['id', 'rutinaId', 'rutinaName', 'phaseName', 'phaseNumber', 'dayIndex', 'dayLabel', 'status', 'startedAt', 'endedAt', 'exercises', 'heartRate', 'durationSec'])
    );
    const ex = schema('WatchSession').properties.exercises.items;
    expect(Object.keys(ex.properties).sort()).toEqual(['completedAt', 'difficulty', 'equipmentId', 'name', 'reps', 'sets', 'weightUsed']);
  });

  it('difficulty tokens are exactly the client enum (difficulty.js)', () => {
    const ex = schema('WatchSession').properties.exercises.items;
    expect(ex.properties.difficulty.enum.filter((v) => v !== null)).toEqual(DIFFICULTY_TOKENS);
  });

  it('heartRate is either {avg, max} or null — never a free-form object', () => {
    const variants = schema('WatchSession').properties.heartRate.oneOf;
    expect(variants).toContainEqual({ type: 'null' });
    const obj = variants.find((v) => v.type === 'object');
    expect(obj.additionalProperties).toBe(false);
    expect(obj.required.sort()).toEqual(['avg', 'max']);
  });

  it('a push is bounded and the result tells the watch exactly which ids to dequeue', () => {
    const body = resolve(op('/v1/watch/sessions', 'post').requestBody.content['application/json'].schema);
    expect(body.properties.sessions.maxItems).toBeGreaterThan(0);
    expect(schema('WatchPushResult').required).toEqual(expect.arrayContaining(['accepted', 'rejected', 'revision']));
  });
});

describe('the watch bundle is a read model, not the backup', () => {
  it('is closed and never carries settings, the library or lastWeights', () => {
    const b = schema('WatchBundle');
    expect(b.additionalProperties).toBe(false);
    for (const banned of ['settings', 'rutinas', 'lastWeights', 'data']) expect(b.properties).not.toHaveProperty(banned);
  });

  it('every exercise carries a server-computed exerciseKey', () => {
    expect(schema('WatchExercise').required).toContain('exerciseKey');
  });

  it('supports a conditional pull (If-None-Match → 304)', () => {
    const o = op('/v1/watch/bundle', 'get');
    expect((o.parameters || []).map((p) => p.name)).toContain('If-None-Match');
    expect(o.responses).toHaveProperty('304');
  });
});

describe('CHANGELOG 0.4.0', () => {
  it('logs the watch release', () => {
    const log = read('contract', 'CHANGELOG.md');
    expect(log).toMatch(/## 0\.4\.0/);
    for (const topic of [/deviceAuth/, /\/v1\/devices\/claim/, /\/v1\/watch\/bundle/, /\/v1\/watch\/sessions/, /invalid_pairing_code/, /pairing_expired/, /heartRate/]) {
      expect(log, String(topic)).toMatch(topic);
    }
  });
});
