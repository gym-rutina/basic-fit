/**
 * The one place that touches `localStorage` and swallows its failures.
 *
 * Storage can be unavailable (private-browsing denial, storage disabled, even
 * reading the `localStorage` global can throw) or full (quota). A device in
 * that state must lose the setting, never fail to boot — so none of these
 * throw. Everything is synchronous, as every caller needs its first paint.
 *
 * The persisted-setting modules (`clubStorage.js`, `uiLangStorage.js`, …)
 * layer their own key, parsing and validation on top; this module has no
 * opinion about either.
 */

/** @returns {string|null} the raw stored value; null when absent OR unreadable. */
export function getItem(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** @returns {boolean} true = persisted; false = the write failed (quota / disabled). */
export function setItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * JSON-serialises `value` and stores it. Serialising is part of the guarded
 * write: a value that cannot be serialised (circular, BigInt, a throwing
 * `toJSON`) fails exactly like a rejected write.
 *
 * @returns {boolean} true = persisted; false = serialising or the write failed.
 */
export function setJson(key, value) {
  try {
    return setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

/** Removes the key. A removal that fails leaves nothing a caller could act on. */
export function removeItem(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to do — the next read degrades to "nothing stored" anyway.
  }
}
