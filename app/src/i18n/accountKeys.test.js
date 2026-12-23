import { describe, it, expect } from 'vitest';
import { UI_LOCALES, CATALOGS } from './index.js';
import { disclaimerKeys } from '../test-utils/copy.js';

/**
 * account-and-devices-ui AC8, AC17, AC27, AC38 + D27 (tech-plan §5.6) — the copy
 * gate. `catalogs.test.js` already proves the six catalogs have identical key
 * sets and tokens; this file proves the feature's keys EXIST in all six, with
 * the interpolation tokens the screens (and the screen tests) rely on, and pins
 * the few wording INVARIANTS the spec makes load-bearing:
 *   - the delete sheet says "15 days" and never "stop working" (crux B);
 *   - the Sync caption admits the app uploads nothing yet and promises nothing
 *     (AC38);
 *   - the invalid-code message names the three collapsed causes (crux C);
 *   - the unofficial-disclaimer key has LANDED (D27): while it has not, this
 *     feature cannot build, and the failing test names why.
 * Wording itself is hand-authored per locale (AC27, never machine-translated):
 * nothing here asserts a sentence.
 */

/** key → interpolation tokens of its es string. */
const KEYS = {
  'settings.account.title': [],
  'settings.account.signedOut': [],
  'settings.account.pending': ['date'],
  'settings.account.pendingNoDate': [],
  'account.title': [],
  'account.email.createsHint': [],
  'account.privacy.body': [],
  'account.email.label': [],
  'account.email.send': [],
  'account.email.sending': [],
  'account.email.hintInvalid': [],
  'account.notice.sessionEnded': [],
  'account.notice.purged': [],
  'account.signedOutStatus': [],
  'account.code.heading': [],
  'account.code.sentTo': ['email'],
  'account.code.beHint': [],
  'account.code.digit': ['n', 'total'],
  'account.code.verify': [],
  'account.code.verifying': [],
  'account.code.resend': [],
  'account.code.resendIn': ['time'],
  'account.code.later': [],
  'account.code.resendReady': [],
  'account.code.resent': [],
  'account.code.changeEmail': [],
  'account.code.verifyReady': [],
  'account.error.invalidCode': [],
  'account.error.invalidCodeLimit': [],
  'account.error.codeUsedUp': [],
  'account.error.rateLimited': ['time'],
  'account.error.rateLimitedGeneric': [],
  'account.error.providerUnavailable': [],
  'account.error.offline': [],
  'account.error.invalidRequest': [],
  'account.error.generic': [],
  'account.time.minutes': ['n'],
  'account.signedIn': [],
  'account.created': [],
  'account.restored': [],
  'account.refreshFailed': [],
  'account.checking': [],
  'account.signOut': [],
  'account.signingOut': [],
  'account.delete.action': [],
  'account.delete.busy': [],
  'account.delete.title': [],
  'account.delete.body': [],
  'account.delete.bodyWatches': [],
  'account.delete.error': [],
  'account.pending.title': [],
  'account.pending.bodyDate': ['date'],
  'account.pending.bodyFallback': [],
  'account.pending.restore': [],
  'account.pending.requesting': [],
  'account.pending.cooldown': ['time'],
  'account.restore.heading': [],
  'account.restore.sentTo': ['email'],
  'sync.title': [],
  'sync.state.on': [],
  'sync.state.off': [],
  'sync.turnOn': [],
  'sync.turningOn': [],
  'sync.turnOff': [],
  'sync.caption.off': [],
  'sync.caption.on': [],
  'sync.note.plus': [],
  'sync.note.unavailable': [],
  'sync.status.on': [],
  'sync.status.off': [],
  'sync.off.title': [],
  'sync.off.body': [],
  'sync.off.confirm': [],
  'sync.off.busy': [],
  'sync.off.error': [],
  'devices.title': [],
  'devices.loading': [],
  'devices.empty': [],
  'devices.loadError': [],
  'devices.loadOffline': [],
  'devices.synced': ['date'],
  'devices.neverSynced': [],
  'devices.listLabel': [],
  'devices.unlink.aria': ['name'],
  'devices.add': [],
  'devices.add.title': [],
  'devices.add.body': [],
  'devices.claim.action': [],
  'devices.claim.busy': [],
  'devices.claim.success': ['name'],
  'devices.claim.invalidPairing': [],
  'devices.note.needsPlus': [],
  'devices.note.needsSync': [],
  'devices.note.turnOnSync': [],
  'devices.note.notAvailable': [],
  'devices.unlink.title': ['name'],
  'devices.unlink.body': ['name'],
  'devices.unlink.confirm': [],
  'devices.unlink.busy': [],
  'devices.unlink.error': [],
  'devices.unlinked': [],
};

const tokensOf = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('the feature\'s catalog keys exist in all six locales with the expected tokens (AC27)', () => {
  it.each(UI_LOCALES)('%s has every key as a non-empty string with the interpolation tokens the screens pass', (locale) => {
    const problems = [];
    for (const [key, tokens] of Object.entries(KEYS)) {
      const value = CATALOGS[locale][key];
      if (typeof value !== 'string' || value.trim() === '') {
        problems.push(`${key}: missing`);
        continue;
      }
      const have = tokensOf(value);
      if (JSON.stringify(have) !== JSON.stringify([...tokens].sort())) problems.push(`${key}: tokens ${JSON.stringify(have)} ≠ ${JSON.stringify(tokens)}`);
    }
    expect(problems).toEqual([]);
  });

  it('the be-only hint is a key like any other (rendered only when the locale is be: see the screen tests)', () => {
    for (const locale of UI_LOCALES) expect(CATALOGS[locale]['account.code.beHint']).toBeTruthy();
  });
});

describe('the unofficial-disclaimer key has landed (D27, OQ10) — this feature builds only after it', () => {
  it('a disclaimer key exists and says Basic-Fit in every locale', () => {
    const keys = disclaimerKeys('es');
    expect(keys.length, 'the unofficial-disclaimer feature (2026-10-18) has not added its i18n key: Cmok must return `blocked`, not add a parallel key').toBeGreaterThan(0);
    for (const locale of UI_LOCALES) {
      for (const key of keys) expect(CATALOGS[locale][key], `${locale}:${key}`).toMatch(/basic-?fit/i);
    }
  });

  it('this feature adds no notice key of its own', () => {
    expect(Object.keys(CATALOGS.es).filter((k) => /^account\./.test(k) && /disclaimer|unofficial|affiliat/i.test(k))).toEqual([]);
  });
});

describe('wording invariants the spec makes load-bearing', () => {
  it.each(UI_LOCALES)('%s: the delete sheet states the 15-day grace (a number survives translation)', (locale) => {
    expect(CATALOGS[locale]['account.delete.body']).toMatch(/\b15\b/);
  });

  it('es/en: the delete sheet says watches are PAUSED and unsynced watch workouts are LOST, and never that watches "stop working" (AC17)', () => {
    const es = `${CATALOGS.es['account.delete.body']} ${CATALOGS.es['account.delete.bodyWatches']}`;
    const en = `${CATALOGS.en['account.delete.body']} ${CATALOGS.en['account.delete.bodyWatches']}`;
    expect(es).toMatch(/paus/i);
    expect(es).toMatch(/perd/i);
    expect(es).not.toMatch(/dejan de funcionar|dejar[aá]n de funcionar|no funcionar/i);
    expect(en).toMatch(/pause/i);
    expect(en).toMatch(/lost/i);
    expect(en).not.toMatch(/stop(s)? working/i);
  });

  it('es/en: the Sync "on" caption admits the app uploads nothing yet and promises nothing: no year, no "soon", no "will sync" (AC38)', () => {
    expect(CATALOGS.en['sync.caption.on']).toMatch(/doesn.t upload|does not upload/i);
    expect(CATALOGS.en['sync.caption.on']).not.toMatch(/\b20\d\d\b|\bsoon\b|\bwill\b/i);
    expect(CATALOGS.es['sync.caption.on']).toMatch(/no sube/i);
    expect(CATALOGS.es['sync.caption.on']).not.toMatch(/\b20\d\d\b|pronto|pr[oó]ximamente|\bser[aá]\b|sincronizar[aá]/i);
  });

  it('es/en: the Sync "off" caption says it is a Plus feature; the turn-off sheet says the cloud copy is deleted and watches stay linked (AC36)', () => {
    expect(CATALOGS.en['sync.caption.off']).toMatch(/plus/i);
    expect(CATALOGS.es['sync.caption.off']).toMatch(/plus/i);
    expect(CATALOGS.en['sync.off.body']).toMatch(/deleted/i);
    expect(CATALOGS.en['sync.off.body']).toMatch(/stay linked/i);
    expect(CATALOGS.es['sync.off.body']).toMatch(/eliminar/i);
    expect(CATALOGS.es['sync.off.body']).toMatch(/vinculados/i);
  });

  it('es/en: the invalid-code message names all three causes the contract collapses — wrong, expired, replaced (AC12)', () => {
    expect(CATALOGS.en['account.error.invalidCode']).toMatch(/wrong/i);
    expect(CATALOGS.en['account.error.invalidCode']).toMatch(/expired/i);
    expect(CATALOGS.en['account.error.invalidCode']).toMatch(/replaced/i);
    expect(CATALOGS.es['account.error.invalidCode']).toMatch(/incorrect/i);
    expect(CATALOGS.es['account.error.invalidCode']).toMatch(/caduc/i);
    expect(CATALOGS.es['account.error.invalidCode']).toMatch(/sustitu|reemplaz/i);
  });

  it('es/en: the post-purge notice says the account was deleted and a new, empty account is created (AC40)', () => {
    expect(CATALOGS.en['account.notice.purged']).toMatch(/deleted/i);
    expect(CATALOGS.en['account.notice.purged']).toMatch(/new, empty account/i);
    expect(CATALOGS.es['account.notice.purged']).toMatch(/elimin/i);
    expect(CATALOGS.es['account.notice.purged']).toMatch(/nueva y vac[ií]a/i);
  });

  it('the wrong-code lines never carry a number of attempts left (AC41): the limit line says five, as a rule, not a counter', () => {
    for (const locale of UI_LOCALES) {
      for (const key of ['account.error.invalidCode', 'account.error.invalidCodeLimit', 'account.error.codeUsedUp']) {
        expect(tokensOf(CATALOGS[locale][key]), `${locale}:${key}`).toEqual([]);
      }
    }
  });
});
