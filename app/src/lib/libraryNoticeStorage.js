/**
 * multi-rutina-library D-H — the one-shot "your program now lives in
 * Mis rutinas" migration notice flag. Plain localStorage boolean following
 * onboardingStorage's try/catch degrade pattern exactly: storage-disabled
 * environments just see the notice once per visit instead of throwing.
 *
 * The exported const exists for backup-registry parity (F8 convention).
 */

import { getItem, setItem } from './safeStorage.js';

export const LIBRARY_NOTICE_KEY = 'rutina:libraryNoticeSeen';

/** @returns {boolean} true once the user has acknowledged the library notice */
export function hasSeenLibraryNotice() {
  return getItem(LIBRARY_NOTICE_KEY) === 'true'; // storage disabled → false: the notice shows once per visit
}

/** Marks the notice acknowledged. Idempotent; never throws. */
export function markLibraryNoticeSeen() {
  setItem(LIBRARY_NOTICE_KEY, 'true'); // storage disabled — nothing persists, the notice shows again next boot
}
