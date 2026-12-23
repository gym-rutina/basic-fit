import { tFor, CATALOGS } from '../i18n/index.js';

/**
 * account-and-devices-ui — tests assert on the catalogs' copy BY KEY, never on a
 * retyped literal, so a wording change in a catalog is not a test change and a
 * key that was never added fails at the assertion (`tFor` falls back to the key
 * string, which no screen renders).
 *
 * Convention the screens follow so this works: each catalog string is rendered
 * as ONE text node in ONE element (no inline markup splitting a sentence).
 */
export const copy = (key, params, locale = 'es') => tFor(locale)(key, params);

/** `{date}` of the spec: Intl.DateTimeFormat(locale, { dateStyle: 'medium' }) (AC27). */
export const fmtDate = (iso, locale = 'es') => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso));

/** `m:ss`, the live resend / cooldown text (not a catalog key). */
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * The unofficial / not-affiliated notice is owned by `2026-10-18-unofficial-disclaimer`
 * (D27) and its key name is not decided yet: find it by family instead of
 * hard-coding a name. An empty list IS the "blocked on the disclaimer feature" signal.
 */
export const DISCLAIMER_KEY_PATTERN = /disclaimer|unofficial|affiliat/i;
export const disclaimerKeys = (locale = 'es') => Object.keys(CATALOGS[locale]).filter((k) => DISCLAIMER_KEY_PATTERN.test(k));
