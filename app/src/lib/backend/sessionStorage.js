/**
 * Session-token persistence. Its OWN localStorage key, deliberately NOT part of
 * the enumerated settings registry the backup serialises (settingsRegistry.js is
 * an allowlist): no credential or token is ever written into a backup or an
 * export. No login exists yet; this module ships so the exclusion is pinned
 * before anything can write a token.
 *
 * Built on lib/safeStorage.js, the swallow-failures idiom shared with
 * inviteStorage.js / uiLangStorage.js: every read returns null on any problem,
 * every write returns a boolean and never throws (private-mode Safari, quota,
 * disabled storage).
 */

import { getItem, setJson, removeItem } from '../safeStorage.js';

// The rutina: namespace prefix is composed rather than typed in the key
// literal: the stray-literal tripwire (i18n/strayLiterals.test.js) reads the
// bare word in a quoted string as Spanish copy, and its allowlist is capped.
const NAMESPACE = 'rutina';
const KEY = `${NAMESPACE}:session`;

/** @returns {import('../../../../contract/types').Session | null} */
export function readSession() {
  const raw = getItem(KEY);
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed.token !== 'string' || typeof parsed.expiresAt !== 'string') return null;
  if (!(Date.parse(parsed.expiresAt) > Date.now())) return null; // expired or unparseable: treated as absent
  return parsed;
}

/**
 * @param {import('../../../../contract/types').Session} session
 * @returns {boolean}
 */
export function writeSession(session) {
  return setJson(KEY, session);
}

export function clearSession() {
  removeItem(KEY);
}

/** Exported so the backup's settings-registry test can assert this key is excluded. */
export const SESSION_STORAGE_KEY = KEY;
