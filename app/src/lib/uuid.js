/**
 * The one local record-id generator (sessions, library entries, equipment
 * reports): `crypto.randomUUID()` when the Web Crypto API has it.
 *
 * The fallback covers environments without it (older Node in CI). Not
 * cryptographically random — fine for a local, non-security-sensitive
 * client-side record id.
 */
export function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
