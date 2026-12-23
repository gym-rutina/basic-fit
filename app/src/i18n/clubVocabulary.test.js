import { describe, it, expect } from 'vitest';
import { CATALOGS, UI_LOCALES } from './index.js';

/**
 * tech-debt-cleanup Gate I (audit F28a, owner decision 2026-10-23). A Basic-Fit
 * location is a CLUB everywhere in the UI. Three strings still called it a
 * gym / gimnasio / salle de sport / sportschool / зала
 * (`onboarding.clubStep.title`, `backup.bearerWarning`, `catalog.subtitle`), so
 * the same place had two names inside one flow. Data identifiers keep "gym"
 * (intentional vocabulary layering — spec Q3); this guard is about COPY only.
 *
 * de is exempt on purpose: de.js documents "Studio" as the Basic-Fit DE club
 * term and the entire de club flow uses it ("Mein Studio"); swapping three
 * strings to "Club" would create the mixed vocabulary this change removes.
 * The owner may override (spec Open Question 1).
 *
 * "Gym Rutina" is the product's own name (the watch app), not a location.
 */
const GYM_WORDS = {
  es: /gimnasio/i,
  en: /\bgyms?\b/i,
  fr: /\bsalles?(?: de sport)?\b/i,
  nl: /\bsportschool\p{L}*/iu,
  // \b is ASCII-only: Belarusian needs Unicode lookarounds. "зал" must be a whole
  // word (or its case forms) — "расказалі" and "зайсці" are not the hall.
  be: /(?<![\p{L}])(?:зал(?:а|у|е|ы|ах|ам|ай|ой)?|трэнажорн\p{L}*)(?![\p{L}])/iu,
};

describe.each(Object.keys(GYM_WORDS))('%s catalog names the location a club, never a gym', (locale) => {
  const offenders = Object.entries(CATALOGS[locale]).filter(([, value]) => typeof value === 'string' && GYM_WORDS[locale].test(value.replaceAll('Gym Rutina', '')));

  it('has no UI string that says gym / gimnasio / salle / sportschool / зала', () => {
    expect(offenders.map(([key, value]) => `${key}: ${value}`)).toEqual([]);
  });
});

describe('club copy keeps six-locale parity', () => {
  it.each(['onboarding.clubStep.title', 'backup.bearerWarning', 'catalog.subtitle'])('%s exists and is non-empty in every UI locale', (key) => {
    for (const locale of UI_LOCALES) {
      expect(typeof CATALOGS[locale][key], `${locale}:${key}`).toBe('string');
      expect(CATALOGS[locale][key].trim().length, `${locale}:${key}`).toBeGreaterThan(0);
    }
  });
});
