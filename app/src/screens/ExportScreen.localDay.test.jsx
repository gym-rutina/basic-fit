import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from '../test-utils/router.jsx';
import { ExportScreen } from './ExportScreen.jsx';
import * as db from '../lib/db.js';
import { downloadJson } from '../lib/downloadJson.js';
import { I18nProvider } from '../i18n/index.js';
import { localDateKey } from '../lib/progress.js';

/**
 * tech-debt-cleanup Gate G / F11. The Export screen's "last 30 days" range and
 * the download filename used the UTC day (`toISOString().slice(0,10)`) while
 * every other day-keyed screen uses the LOCAL day, so late evening west of
 * UTC (or just after midnight east of it) the file was stamped with
 * tomorrow's/yesterday's date and the 30-day window started a day off.
 *
 * Out of scope by decision: the per-entry `date` INSIDE the export stays UTC
 * (exportFormat.utcDates.test.js). Entries below are chosen away from that
 * boundary so only the range start and the filename are under test.
 */
vi.mock('../lib/db.js', () => ({ listSessions: vi.fn() }));
vi.mock('../lib/downloadJson.js', () => ({ downloadJson: vi.fn() }));

const ORIGINAL_TZ = process.env.TZ;

const session = (...exercises) => ({
  id: 's1',
  status: 'completed',
  startedAt: '2026-09-01T09:00:00.000Z',
  endedAt: '2026-09-01T09:50:00.000Z',
  dayLabel: 'Lunes',
  dayIndex: 0,
  exercises: exercises.map(([name, completedAt]) => ({ equipmentId: 'g3-s10', name, weightUsed: 40, difficulty: 'normal', completedAt })),
});

function renderScreen() {
  return render(
    <I18nProvider initialLocale="es">
      <MemoryRouter initialEntries={['/export']}>
        <ExportScreen />
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** Sets the device zone and the clock; returns the local day key the app should now use. */
function setNow(tz, isoInstant) {
  process.env.TZ = tz;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(isoInstant));
  return localDateKey(new Date(isoInstant));
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  vi.useRealTimers();
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe('ExportScreen — download filename uses the local day', () => {
  it('west of UTC at 20:30 PDT on the 23rd: rutina-progreso-2026-10-23.json (UTC would say the 24th)', async () => {
    const today = setNow('America/Los_Angeles', '2026-10-24T03:30:00.000Z');
    expect(today).toBe('2026-10-23');
    db.listSessions.mockResolvedValue([session(['Prensa', '2026-10-20T12:00:00.000Z'])]);
    renderScreen();
    await userEvent.setup().click(await screen.findByRole('button', { name: /descargar \.json/i }));
    expect(downloadJson).toHaveBeenCalledTimes(1);
    expect(downloadJson.mock.calls[0][0]).toBe('rutina-progreso-2026-10-23.json');
  });

  it('east of UTC at 01:30 NZDT on the 24th: rutina-progreso-2026-10-24.json (UTC would say the 23rd)', async () => {
    const today = setNow('Pacific/Auckland', '2026-10-23T12:30:00.000Z');
    expect(today).toBe('2026-10-24');
    db.listSessions.mockResolvedValue([session(['Prensa', '2026-10-20T12:00:00.000Z'])]);
    renderScreen();
    await userEvent.setup().click(await screen.findByRole('button', { name: /descargar \.json/i }));
    expect(downloadJson.mock.calls[0][0]).toBe('rutina-progreso-2026-10-24.json');
  });
});

describe('ExportScreen — "last 30 days" starts at the local day 30 days ago', () => {
  it('at 20:30 PDT on 10-23 the window opens on 09-23: a set dated 09-23 is in, 09-20 is out', async () => {
    setNow('America/Los_Angeles', '2026-10-24T03:30:00.000Z');
    db.listSessions.mockResolvedValue([
      session(['Prensa', '2026-09-23T12:00:00.000Z'], ['Remo', '2026-09-20T12:00:00.000Z']),
    ]);
    const user = userEvent.setup();
    renderScreen();
    await user.selectOptions(await screen.findByLabelText(/rango|periodo/i), '30d');
    await waitFor(() => expect(screen.getByText(/Prensa/)).toBeInTheDocument());
    expect(screen.queryByText(/Remo/)).not.toBeInTheDocument();
  });

  it('control: in UTC the window opens on the UTC day (10-24 → 09-24), so the 09-23 set is out and 09-25 is in', async () => {
    // Control: UTC zone, same instant → local day IS the UTC day (10-24), window opens 09-24.
    setNow('UTC', '2026-10-24T03:30:00.000Z');
    db.listSessions.mockResolvedValue([
      session(['Prensa', '2026-09-23T12:00:00.000Z'], ['Remo', '2026-09-25T12:00:00.000Z']),
    ]);
    const user = userEvent.setup();
    renderScreen();
    await user.selectOptions(await screen.findByLabelText(/rango|periodo/i), '30d');
    await waitFor(() => expect(screen.getByText(/Remo/)).toBeInTheDocument());
    expect(screen.queryByText(/Prensa/)).not.toBeInTheDocument();
  });
});
