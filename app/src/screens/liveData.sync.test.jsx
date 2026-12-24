import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { screen, renderHook, act, waitFor, fireEvent, within } from '@testing-library/react';
import { HistoryScreen } from './HistoryScreen.jsx';
import { ActiveSessionScreen } from './ActiveSessionScreen.jsx';
import { useActiveSession } from '../hooks/useActiveSession.js';
import { renderWithSync } from '../test-utils/renderWithSync.jsx';
import { newPhone, usePhone, resetPhones } from '../test-utils/phones.js';
import { makeFakeCloud } from '../test-utils/fakeCloud.js';
import { entry, done, running } from '../test-utils/syncFixtures.js';
import { copy } from '../test-utils/copy.js';
import { saveSession, restoreFromBackup, getActiveSession } from '../lib/db.js';
import { emitDataChanged } from '../lib/sync/events.js';

/** cloud-sync AC15 — open screens show merged data without a reload; UX S13. */

let cloud;
beforeEach(() => {
  resetPhones();
  usePhone(newPhone());
  cloud = makeFakeCloud();
});

const client = () => cloud.client('acc_1', { syncEnabled: true });

describe('merged data on open screens', () => {
  it('History shows a watch workout as soon as the sync applies it (AC15)', async () => {
    await saveSession(done('a', { dayLabel: 'Phone day' }));
    const engine = renderWithSync({ client: client(), element: <HistoryScreen />, path: '/history' });
    await screen.findAllByText(/Phone day/);
    await engine.beginSetup();
    cloud.watchPush(done('w', { dayLabel: 'Watch day' }));

    await act(() => engine.syncNow());

    expect((await screen.findAllByText(/Watch day/)).length).toBeGreaterThan(0);
  });

  it('the workout in progress follows another phone’s workout (D8)', async () => {
    const engine = renderWithSync({ client: client(), element: <p /> });
    const { result } = renderHook(() => useActiveSession());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    cloud.seed({ sessions: [running('theirs')] });

    await act(() => engine.beginSetup());

    await waitFor(() => expect(result.current.session?.id).toBe('theirs'));
  });

  it('says so when another phone deleted the workout on screen (AC15)', async () => {
    await restoreFromBackup({ rutinas: [entry('r1')], activeRutinaId: 'r1', sessions: [running('a')] });
    const engine = renderWithSync({ client: client(), element: <ActiveSessionScreen />, path: '/session' });
    await engine.beginSetup();
    const data = cloud.data();
    data.sessions = [];
    data.marks = { sessions: { a: { state: 'deleted', at: new Date(Date.now() + 1000).toISOString() } }, rutinas: {} };
    cloud.seed(data);

    await act(() => engine.syncNow());

    expect(await screen.findByText(copy('sync.deleted.body'))).toBeInTheDocument();
  });

  it('keeps an exercise completed while the merged workout is being re-read (AC15)', async () => {
    const names = ['Uno', 'Dos'];
    const rutina = entry('r1');
    rutina.rutina.days[0].exercises = names.map((name) => ({ equipmentId: 'g3-s10', name, sets: 3, reps: 10 }));
    const exercises = names.map((name) => ({ equipmentId: 'g3-s10', name, weightUsed: null, difficulty: null, completedAt: null }));
    await restoreFromBackup({ rutinas: [rutina], activeRutinaId: 'r1', sessions: [running('a', { exercises })] });
    renderWithSync({ client: client(), element: <ActiveSessionScreen />, path: '/session' });
    const completeButton = () => screen.findByRole('button', { name: copy('session.markCompleteAction') });
    const pickDifficulty = async () =>
      fireEvent.click(within(await screen.findByRole('radiogroup')).getByText(copy('difficulty.normal')));
    const completed = async () => (await getActiveSession()).exercises.map((e) => Boolean(e.completedAt));
    await pickDifficulty();
    const first = await completeButton();

    // the tap lands after the sync's signal and before the screen's re-read resolves
    emitDataChanged({ deletedActiveId: null });
    fireEvent.click(first);
    await waitFor(async () => expect(await completed()).toEqual([true, false]));
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    await pickDifficulty();
    fireEvent.click(await completeButton());

    await waitFor(async () => expect(await completed()).toEqual([true, true]));
  });
});
