import { describe, it, expect, afterEach } from 'vitest';
import { buildExerciseTrends } from './trends.js';
import { localDateKey } from './progress.js';

/**
 * tech-debt-cleanup Gate G / F11. History's per-exercise trend list labels each
 * entry with a day. The Progress screen already uses the LOCAL calendar day
 * (`localDateKey`); trends.js sliced the UTC prefix, so around local midnight
 * the two screens disagreed about which day a set was logged. The label is
 * now the local day. (The EXPORT format's per-entry `date` stays UTC on
 * purpose — see exportFormat.utcDates.test.js.)
 */
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const sessionAt = (completedAt) => [
  { id: 's1', status: 'completed', exercises: [{ equipmentId: 'g3-s10', name: 'Prensa', weightUsed: 40, difficulty: 'normal', completedAt }] },
];
const dateOf = (completedAt) => buildExerciseTrends(sessionAt(completedAt))[0].entries[0].date;

describe('buildExerciseTrends — entry date is the local calendar day', () => {
  it('east of UTC: a set logged at 11:30 NZDT on the 24th is dated the 24th, not the UTC 23rd', () => {
    process.env.TZ = 'Pacific/Auckland';
    const completedAt = '2026-10-23T22:30:00.000Z';
    expect(dateOf(completedAt)).toBe('2026-10-24');
    expect(dateOf(completedAt)).toBe(localDateKey(new Date(completedAt)));
  });

  it('west of UTC: a set logged at 20:30 PDT on the 23rd is dated the 23rd, not the UTC 24th', () => {
    process.env.TZ = 'America/Los_Angeles';
    const completedAt = '2026-10-24T03:30:00.000Z';
    expect(dateOf(completedAt)).toBe('2026-10-23');
    expect(dateOf(completedAt)).toBe(localDateKey(new Date(completedAt)));
  });

  it('in UTC itself nothing moves', () => {
    process.env.TZ = 'UTC';
    expect(dateOf('2026-10-23T22:30:00.000Z')).toBe('2026-10-23');
  });

  it('newest-first ordering still follows the instant, not the day label', () => {
    process.env.TZ = 'Pacific/Auckland';
    const sessions = [
      {
        id: 's1',
        status: 'completed',
        exercises: [
          { equipmentId: 'g3-s10', name: 'Prensa', weightUsed: 30, difficulty: 'normal', completedAt: '2026-10-23T22:30:00.000Z' },
          { equipmentId: 'g3-s10', name: 'Prensa', weightUsed: 35, difficulty: 'hard', completedAt: '2026-10-23T23:30:00.000Z' },
        ],
      },
    ];
    const [trend] = buildExerciseTrends(sessions);
    expect(trend.entries.map((e) => e.weightUsed)).toEqual([35, 30]);
    expect(trend.entries.map((e) => e.date)).toEqual(['2026-10-24', '2026-10-24']);
  });
});
