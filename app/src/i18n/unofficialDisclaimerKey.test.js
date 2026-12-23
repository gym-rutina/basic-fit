import { describe, it, expect } from 'vitest';
import { CATALOGS, UI_LOCALES } from './index.js';
import { disclaimerKeys } from '../test-utils/copy.js';

/**
 * unofficial-disclaimer AC3 (tech-plan.md): ONE statement key in all six locales,
 * every locale naming Basic-Fit and the owners of the other names. The key family
 * is shared with account-and-devices-ui (`disclaimerKeys`): that feature's
 * accountKeys.test.js reads whatever matches /disclaimer|unofficial|affiliat/i, so
 * every such key here must name Basic-Fit in every locale, and none may live under
 * `account.` (that feature adds no notice of its own).
 */

const KEY = 'settings.unofficialDisclaimer';

describe('the statement key (AC3)', () => {
  it('is the only key of the disclaimer family, under settings., identical in every locale', () => {
    for (const locale of UI_LOCALES) expect(disclaimerKeys(locale), locale).toEqual([KEY]);
  });

  it.each(UI_LOCALES)('%s: one non-empty string, no interpolation tokens, one line', (locale) => {
    const v = CATALOGS[locale][KEY];
    expect(typeof v, `${locale}:${KEY} missing`).toBe('string');
    expect(v.trim()).not.toBe('');
    expect(v).not.toMatch(/\{\w+\}/);
    expect(v).not.toMatch(/[\r\n]/);
  });

  it.each(UI_LOCALES)('%s: names Basic-Fit, Matrix and ZIVA (D1, AC1 wording carried into the app)', (locale) => {
    const v = CATALOGS[locale][KEY] ?? '';
    expect(v).toMatch(/Basic-Fit/); // the hyphenated brand spelling, as the spec writes it
    expect(v).toMatch(/Matrix/);
    expect(v).toMatch(/ZIVA/);
  });

  it('is not the same sentence in every locale: es/en/be/fr/nl/de are each authored', () => {
    const texts = UI_LOCALES.map((l) => CATALOGS[l][KEY]);
    expect(new Set(texts).size).toBe(UI_LOCALES.length);
  });

  it('es/en say "unofficial" and "not affiliated / endorsed / sponsored" (the load-bearing claim)', () => {
    expect(CATALOGS.es[KEY]).toMatch(/no oficial/i);
    expect(CATALOGS.es[KEY]).toMatch(/afiliad/i);
    expect(CATALOGS.es[KEY]).toMatch(/respaldad/i);
    expect(CATALOGS.es[KEY]).toMatch(/patrocinad/i);
    expect(CATALOGS.en[KEY]).toMatch(/unofficial/i);
    expect(CATALOGS.en[KEY]).toMatch(/not affiliated with/i);
    expect(CATALOGS.en[KEY]).toMatch(/endorsed by/i);
    expect(CATALOGS.en[KEY]).toMatch(/sponsored by/i);
  });

  it('no key under account. is of the disclaimer family (account-and-devices-ui adds no notice of its own)', () => {
    for (const locale of UI_LOCALES) {
      expect(Object.keys(CATALOGS[locale]).filter((k) => /^account\./.test(k) && /disclaimer|unofficial|affiliat/i.test(k)), locale).toEqual([]);
    }
  });
});
