import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from './uuid.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('delegates to crypto.randomUUID when the Web Crypto API has it', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'from-crypto' });
    expect(newId()).toBe('from-crypto');
  });

  it('falls back to a v4-shaped, non-repeating id when crypto.randomUUID is missing', () => {
    vi.stubGlobal('crypto', {});
    const a = newId();
    const b = newId();
    expect(a).toMatch(UUID_V4);
    expect(b).toMatch(UUID_V4);
    expect(a).not.toBe(b);
  });
});
