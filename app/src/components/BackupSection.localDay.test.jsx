import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '../i18n/index.js';
import { BackupSection } from './BackupSection.jsx';
import * as db from '../lib/db.js';
import { downloadJson } from '../lib/downloadJson.js';

/**
 * tech-debt-cleanup Gate G / F11. The backup file is named for the day the user
 * made it — their LOCAL day, not the UTC day (full-data-backup AC3 names the
 * format; the day inside the name was UTC by accident).
 */
vi.mock('../lib/db.js', () => ({
  readAllForBackup: vi.fn(),
  restoreFromBackup: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../lib/downloadJson.js', () => ({ downloadJson: vi.fn() }));

const ORIGINAL_TZ = process.env.TZ;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  db.readAllForBackup.mockResolvedValue({ rutinas: [], activeRutinaId: null, sessions: [], lastWeights: [] });
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

async function backupAt(tz, isoInstant) {
  process.env.TZ = tz;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(isoInstant));
  render(
    <I18nProvider initialLocale="es">
      <BackupSection />
    </I18nProvider>,
  );
  await userEvent.setup().click(screen.getByRole('button', { name: /descargar copia completa/i }));
  await waitFor(() => expect(downloadJson).toHaveBeenCalled());
  return downloadJson.mock.calls[0][0];
}

describe('BackupSection — backup filename uses the local day', () => {
  it('west of UTC at 20:30 PDT on the 23rd: rutina-backup-2026-10-23.json', async () => {
    expect(await backupAt('America/Los_Angeles', '2026-10-24T03:30:00.000Z')).toBe('rutina-backup-2026-10-23.json');
  });

  it('east of UTC at 01:30 NZDT on the 24th: rutina-backup-2026-10-24.json', async () => {
    expect(await backupAt('Pacific/Auckland', '2026-10-23T12:30:00.000Z')).toBe('rutina-backup-2026-10-24.json');
  });
});
