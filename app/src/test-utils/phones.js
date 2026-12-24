import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { UI_LANG_KEY } from '../lib/uiLangStorage.js';

/**
 * cloud-sync — several phones in one test: each has its own IndexedDB and localStorage. db.js opens
 * the global `indexedDB` on every call, so switching the global switches the phone. Never switch while
 * a call of the other phone is still pending.
 */
let current = null;

const dump = () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))]));

export function newPhone(settings = {}) {
  return { idb: new IDBFactory(), storage: { [UI_LANG_KEY]: 'es', ...settings } };
}

export function usePhone(phone) {
  if (current) current.storage = dump();
  localStorage.clear();
  for (const [k, v] of Object.entries(phone.storage)) localStorage.setItem(k, v);
  globalThis.indexedDB = phone.idb;
  current = phone;
  return phone;
}

export function resetPhones() {
  current = null;
  localStorage.clear();
}
