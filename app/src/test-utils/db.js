import { DB_NAME } from '../lib/db.js';

/**
 * Deletes the app's IndexedDB database so the next test starts from a fresh
 * install. fake-indexeddb persists across tests within one file's worker, and
 * the db/library suites pin exact record counts, so each of them resets in
 * `beforeEach`.
 *
 * Resolves on `onblocked` too: a connection a previous test left open must not
 * hang the suite — fake-indexeddb completes the delete once it closes.
 * Import the name from `lib/db.js` (never retype the literal) so a rename of
 * the storage contract is caught in exactly one place (`db.name.test.js`).
 */
export function resetDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}
