import { describe, it, expect } from 'vitest';
import { CATALOGS } from './index.js';

/** cloud-sync AC26 — the six catalogs carry the new copy, and none still says training stays on the device. */

const NEW_KEYS = [
  ...['title', 'intro', 'routines', 'settings', 'watch', 'noLink', 'off', 'agree'].map((k) => `sync.consent.${k}`),
  ...['title', 'otherAccount', 'phone', 'cloud', 'routines', 'workouts', 'body', 'current', 'twice', 'action', 'busy', 'error'].map((k) => `sync.combine.${k}`),
  'sync.status.combined',
  'sync.notSetUp',
  'sync.setUp',
  'sync.lastSynced',
  'sync.now',
  'sync.running',
  ...['offline', 'generic', 'full', 'update'].map((k) => `sync.error.${k}`),
  'sync.note.offElsewhere',
  ...['title', 'body', 'confirm'].map((k) => `sync.offAnyway.${k}`),
  ...['title', 'body', 'ok'].map((k) => `sync.deleted.${k}`),
  'sync.restore.note',
  'sync.restore.confirm',
  'sync.backup.caption',
  'sync.delete.also',
  'sync.accountDelete.first',
  'sync.settings.attention',
];

/** The sentences that stop being true (es/en/be from the shipped catalogs; fr/nl/de checked by change of value). */
const STALE = {
  es: { 'account.privacy.body': /se quedan en este dispositivo/i, 'sync.caption.on': /no sube/i },
  en: { 'account.privacy.body': /stays? on this device/i, 'sync.caption.on': /does not upload|doesn.t upload/i },
  be: { 'account.privacy.body': /застаюцца на гэтай прыладзе/i },
};

describe.each(Object.keys(CATALOGS))('cloud-sync copy: %s', (locale) => {
  const catalog = CATALOGS[locale];

  it('has every new key (AC26)', () => {
    expect(NEW_KEYS.filter((k) => !catalog[k])).toEqual([]);
  });

  it('keeps the {time} token of the last-synced line', () => {
    expect(catalog['sync.lastSynced']).toContain('{time}');
  });

  it('no longer claims training stays on this device (AC26)', () => {
    for (const [key, pattern] of Object.entries(STALE[locale] ?? {})) expect(catalog[key]).not.toMatch(pattern);
    // Plus-off caption and privacy line must say a copy goes to the cloud.
    expect(catalog['account.privacy.body']).toMatch(/cloud|nube|воблак|nuage|Cloud/i);
    expect(catalog['sync.caption.on']).toMatch(/cloud|nube|воблак|nuage|Cloud/i);
  });
});
