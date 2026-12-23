// @vitest-environment node
import { describe, it, expect } from 'vitest';
import Ajv from 'ajv';
import { read, loadOpenApi, resolvePointer } from './helpers.mjs';

/**
 * Contract 0.6.1 — the declared answers of the sync operations (backend
 * feature `sync`, "Contract changes needed"). The backend's conformance tests
 * and the PWA's sync client are both built against these.
 */

const doc = () => loadOpenApi();
const op = (path, method) => doc().paths[path][method];
const resolve = (s) => (s && s.$ref ? resolvePointer(doc(), s.$ref) : s);
const jsonSchema = (body) => body.content['application/json'].schema;
const validator = (schema) =>
  new Ajv({ strict: false, allErrors: true, validateFormats: false }).compile({ ...schema, components: doc().components });

const envelope = () => ({
  formatVersion: 1,
  appVersion: '1.36.0',
  exportedAt: '2026-12-23T10:00:00Z',
  data: { rutinas: [], activeRutinaId: null, sessions: [{ id: 's1' }], lastWeights: [], settings: {} },
});

describe('declared answers', () => {
  it.each([
    ['/v1/sync', 'get', ['200', '401', '402', '403', '404', '409']],
    ['/v1/sync', 'put', ['200', '400', '401', '402', '403', '404', '409', '412', '413']],
    ['/v1/sync/enabled', 'put', ['200', '400', '401', '402', '403']],
  ])('%s %s answers %j', (path, method, statuses) => {
    expect(Object.keys(op(path, method).responses).sort()).toEqual(statuses);
  });

  it.each([
    ['get', '200'],
    ['put', '200'],
    ['put', '412'],
  ])('%s /v1/sync %s is Cache-Control: no-store', (method, status) => {
    const header = resolve(op('/v1/sync', method).responses[status].headers['Cache-Control']);
    expect(header.schema.enum).toEqual(['no-store']);
  });
});

describe('PUT /v1/sync', () => {
  it('documents If-Match "0" as the first upload', () => {
    const o = op('/v1/sync', 'put');
    expect(o.description).toContain('If-Match: "0"');
    expect(o.parameters.find((p) => p.name === 'If-Match').required).toBe(true);
  });

  it('takes an envelope whose sessions each have a string id, unknown fields allowed', () => {
    const v = validator(jsonSchema(op('/v1/sync', 'put').requestBody));
    const withExtra = envelope();
    withExtra.data.sessions = [{ id: 's1', heartRate: null, extra: 1 }];
    expect(v(withExtra)).toBe(true);
    for (const sessions of [[{}], [{ id: 1 }], ['s1']]) {
      const bad = envelope();
      bad.data.sessions = sessions;
      expect(v(bad), JSON.stringify(sessions)).toBe(false);
    }
  });

  it('the 412 body is the snapshot plus code revision_mismatch and message', () => {
    const v = validator(jsonSchema(op('/v1/sync', 'put').responses['412']));
    const snapshot = { ...envelope(), revision: 'abc', storedAt: '2026-12-23T10:00:00Z' };
    const conflict = { ...snapshot, code: 'revision_mismatch', message: 'x' };
    expect(v(conflict)).toBe(true);
    expect(v(snapshot)).toBe(false);
    expect(v({ ...conflict, code: 'internal' })).toBe(false);
    for (const field of ['message', 'revision', 'storedAt', 'data']) {
      const bad = { ...conflict };
      delete bad[field];
      expect(v(bad), field).toBe(false);
    }
  });

  it('types.d.ts mirrors the 412 body', () => {
    const block = read('contract', 'types.d.ts').match(/export interface SyncConflict extends SyncSnapshot\s*\{([\s\S]*?)\n\}/)?.[1];
    expect(block).toMatch(/code\s*:\s*'revision_mismatch'/);
    expect(block).toMatch(/message\s*:\s*string/);
  });
});

describe('PUT /v1/sync/enabled', () => {
  it('takes exactly {enabled: boolean}', () => {
    const v = validator(jsonSchema(op('/v1/sync/enabled', 'put').requestBody));
    expect(v({ enabled: true })).toBe(true);
    expect(v({ enabled: false })).toBe(true);
    for (const bad of [{}, { enabled: 'false' }, { enabled: true, extra: 1 }]) expect(v(bad), JSON.stringify(bad)).toBe(false);
  });

  it('says turning sync off needs no Plus, here and in the plus_required row', () => {
    expect(op('/v1/sync/enabled', 'put').description).toMatch(/needs NO Plus/);
    const row = read('contract', 'errors.md').match(/^\|\s*`plus_required`.*$/m)[0];
    expect(row).toMatch(/\*\*off\*\*.*needs no Plus/);
  });
});

describe('CHANGELOG 0.6.1', () => {
  it('has a dated entry ahead of 0.6.0', () => {
    const log = read('contract', 'CHANGELOG.md');
    const at = log.search(/^## 0\.6\.1 — \d{4}-\d{2}-\d{2} — /m);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(log.indexOf('## 0.6.0'));
  });
});
