import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getItem, setItem, setJson, removeItem } from './safeStorage.js';

describe('safeStorage — the never-throw localStorage contract', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('round-trips a value, and getItem is null for an absent key', () => {
    expect(getItem('k')).toBeNull();
    expect(setItem('k', 'v')).toBe(true);
    expect(getItem('k')).toBe('v');
    removeItem('k');
    expect(getItem('k')).toBeNull();
  });

  it('getItem returns null when the read throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied');
    });
    expect(getItem('k')).toBeNull();
  });

  it('setItem returns false when the write throws (quota / disabled)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota');
    });
    expect(setItem('k', 'v')).toBe(false);
  });

  it('setJson stores the serialised value, and returns false instead of throwing when it cannot serialise', () => {
    expect(setJson('k', { a: 1 })).toBe(true);
    expect(getItem('k')).toBe('{"a":1}');
    const circular = {};
    circular.self = circular;
    expect(setJson('k2', circular)).toBe(false);
    expect(getItem('k2')).toBeNull();
    expect(setJson('k3', { n: 1n })).toBe(false); // BigInt
  });

  it('setJson returns false when the write itself throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota');
    });
    expect(setJson('k', { a: 1 })).toBe(false);
  });

  it('removeItem does not throw when the removal throws', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied');
    });
    expect(() => removeItem('k')).not.toThrow();
  });

  it('survives the localStorage global itself being unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(getItem('k')).toBeNull();
    expect(setItem('k', 'v')).toBe(false);
    expect(() => removeItem('k')).not.toThrow();
  });
});
