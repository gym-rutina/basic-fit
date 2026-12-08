import { describe, it, expect, afterAll } from 'vitest';
import 'fake-indexeddb/auto';
import { DB_NAME, listSessions } from './db.js';

/**
 * tech-debt-cleanup Gate D / F15. `DB_NAME` becomes an export so test-utils
 * (`resetDb`) and the specs stop retyping the literal. The VALUE is a storage
 * contract: it names the IndexedDB database already living on every user's
 * device, so renaming it would silently orphan their history and library.
 */
describe('DB_NAME', () => {
  afterAll(() => new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  }));

  it('is the database name already shipped to users', () => {
    expect(DB_NAME).toBe('basicfit-rutina');
  });

  it('is the name db.js actually opens (not a decoy constant)', async () => {
    await listSessions();
    const names = (await indexedDB.databases()).map((d) => d.name);
    expect(names).toContain(DB_NAME);
  });
});
