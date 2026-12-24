import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import { startSyncScheduler } from './scheduler.js';
import { saveSession, deleteSessions, saveRutinaEntry, activateRutina, deleteRutina } from '../db.js';
import { resetDb } from '../../test-utils/db.js';
import { entry, done, running, lifted } from '../../test-utils/syncFixtures.js';

/** cloud-sync tech-plan §5 — the D9 events, and nothing else (AC16). */

const MIN = 60_000;
let engine;
let stop;
let clock;

const settle = () => new Promise((r) => setTimeout(r, 20));
const show = async (state = 'visible') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
};

beforeEach(async () => {
  await resetDb();
  clock = Date.parse('2026-12-24T10:00:00.000Z');
  engine = { syncNow: vi.fn(async () => ({ status: 'synced' })) };
});
afterEach(() => {
  stop?.();
  vi.restoreAllMocks();
});

const start = async () => {
  stop = startSyncScheduler({ engine, now: () => clock });
  await settle();
};

describe('startSyncScheduler', () => {
  it('syncs when the app opens and on return to the foreground, at most every 5 minutes', async () => {
    await start();
    expect(engine.syncNow).toHaveBeenCalledTimes(1);
    clock += 4 * MIN;
    await show();
    expect(engine.syncNow).toHaveBeenCalledTimes(1);
    clock += 2 * MIN;
    await show('hidden');
    expect(engine.syncNow).toHaveBeenCalledTimes(1);
    await show();
    expect(engine.syncNow).toHaveBeenCalledTimes(2);
  });

  it('syncs when the connection returns', async () => {
    await start();
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(engine.syncNow).toHaveBeenCalledTimes(2);
  });

  it('syncs after a finished or discarded workout, a routine change and a deletion, not per exercise', async () => {
    await start();
    engine.syncNow.mockClear();
    const after = async (change) => {
      await change();
      await settle();
      const n = engine.syncNow.mock.calls.length;
      engine.syncNow.mockClear();
      return n;
    };

    expect(await after(() => saveSession(running('a', { exercises: [lifted(20, '2026-12-24T10:00:00.000Z')] })))).toBe(0);
    expect(await after(() => saveSession(done('a', { status: 'abandoned' })))).toBe(1);
    expect(await after(() => deleteSessions(['a']))).toBe(1);
    let saved;
    expect(await after(async () => (saved = await saveRutinaEntry(entry('x').rutina)))).toBe(1);
    expect(await after(() => activateRutina(saved.id))).toBe(1);
    expect(await after(() => deleteRutina(saved.id))).toBe(1);
  });

  it('does nothing after stop', async () => {
    await start();
    stop();
    window.dispatchEvent(new Event('online'));
    await saveSession(done('a'));
    await settle();
    expect(engine.syncNow).toHaveBeenCalledTimes(1);
  });
});
