import { describe, it, expect } from 'vitest';
import { HttpBackend } from './HttpBackend.js';

/** cloud-sync tech-plan §6 — the 412 body is the current snapshot and must reach the caller. */

const respond = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

describe('pushSnapshot', () => {
  it('rejects a 412 with the current snapshot attached (AC18)', async () => {
    const body = { code: 'revision_mismatch', message: 'm', revision: '7', storedAt: 's', formatVersion: 1, data: { sessions: [] } };
    const client = new HttpBackend({ baseUrl: 'http://localhost', tenantId: 't', fetchImpl: respond(412, body) });
    const err = await client.pushSnapshot({}, '6').catch((e) => e);
    expect(err.code).toBe('revision_mismatch');
    expect(err.snapshot).toMatchObject({ revision: '7', data: { sessions: [] } });
  });
});
