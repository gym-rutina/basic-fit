import { describe, it, expect, afterEach } from 'vitest';
import { buildExportPayload } from './exportFormat.js';

/**
 * tech-debt-cleanup Gate G / F11 (owner decision 2026-10-23): the Export screen's
 * range and filenames move to the local day, but the exported artifact — the
 * JSON/Markdown a user pastes into an LLM, documented in docs/export-format.md —
 * keeps its UTC `date` fields. This pins that: the same input must produce
 * the same bytes in every time zone, today and after Gate G.
 */
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const SESSIONS = [
  {
    id: 's1',
    status: 'completed',
    dayLabel: 'Lunes',
    startedAt: '2026-10-23T22:00:00.000Z',
    exercises: [
      { equipmentId: 'g3-s10', name: 'Prensa', weightUsed: 40, difficulty: 'normal', completedAt: '2026-10-23T22:30:00.000Z' },
    ],
  },
  { id: 's2', status: 'abandoned', dayLabel: 'Martes', startedAt: '2026-10-23T23:45:00.000Z', exercises: [] },
];

const run = (tz) => {
  process.env.TZ = tz;
  return buildExportPayload(SESSIONS);
};

describe('buildExportPayload — per-entry dates are UTC regardless of the device time zone', () => {
  it('stamps the UTC calendar day even where the local day is already the 24th', () => {
    const { json, markdown } = run('Pacific/Auckland');
    expect(json.exercises['g3-s10::prensa']).toEqual([{ date: '2026-10-23', weightUsed: 40, difficulty: 'normal' }]);
    expect(markdown).toContain('Martes — 2026-10-23 (');
  });

  it('is byte-identical across Auckland, UTC and Los Angeles', () => {
    const auckland = run('Pacific/Auckland');
    const utc = run('UTC');
    const la = run('America/Los_Angeles');
    expect(JSON.stringify(auckland)).toBe(JSON.stringify(utc));
    expect(JSON.stringify(la)).toBe(JSON.stringify(utc));
  });
});
