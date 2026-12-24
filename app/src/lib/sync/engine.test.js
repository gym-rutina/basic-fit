import { describe, it, expect, beforeEach, vi } from 'vitest';
import { newPhone, usePhone, resetPhones } from '../../test-utils/phones.js';
import { makeFakeCloud } from '../../test-utils/fakeCloud.js';
import { entry, done, running, lifted, ids } from '../../test-utils/syncFixtures.js';
import {
  saveRutinaEntry,
  saveSession,
  deleteSessions,
  getActiveSession,
  listSessions,
  readAllForBackup,
  restoreFromBackup,
} from '../db.js';
import { UI_LANG_KEY } from '../uiLangStorage.js';
import { createSyncEngine } from './engine.js';
import { emitLocalChange } from './events.js';

/** cloud-sync tech-plan §4 — two phones and a watch against a fake `/v1/sync`. */

const make = (client) => createSyncEngine({ client, validateRutina: () => ({ valid: true, errors: [] }) });
let cloud;
let A;

beforeEach(() => {
  resetPhones();
  cloud = makeFakeCloud();
  A = usePhone(newPhone());
});

/** Consent given and, if asked, the combine confirmed. */
async function setUp(engine) {
  const first = await engine.beginSetup();
  return first.status === 'confirm' ? engine.confirmSetup() : first;
}

async function phoneWith(client, ...sessions) {
  for (const s of sessions) await saveSession(s);
  const engine = make(client);
  await setUp(engine);
  return engine;
}

describe('first sync', () => {
  it('asks with both counts when both sides hold data, and changes nothing until confirmed (AC1)', async () => {
    cloud.seed({ rutinas: [entry('r2')], sessions: [done('b'), done('c')] });
    await saveSession(done('a'));
    const engine = make(cloud.client());

    const asked = await engine.beginSetup();

    expect(asked).toMatchObject({ status: 'confirm', phone: { rutinas: 0, sessions: 1 }, cloud: { rutinas: 1, sessions: 2 }, otherAccount: false });
    expect(cloud.log).toEqual(['get']);
    expect(ids(await listSessions())).toEqual(['a']);
    expect((await engine.syncNow()).status).toBe('not-set-up');
    expect(cloud.log).toEqual(['get']);
  });

  it('copies phone data to an empty cloud without asking, ending with an upload (AC3, AC4)', async () => {
    await saveSession(done('a'));
    const client = cloud.client('acc_1', { syncEnabled: true });

    expect((await make(client).beginSetup()).status).toBe('synced');

    expect(client.pushSnapshot.mock.calls[0][1]).toBe('0');
    expect(ids(cloud.data().sessions)).toEqual(['a']);
    expect(cloud.log.at(-1)).toBe('put');
  });

  it('copies cloud data to an empty phone without asking', async () => {
    cloud.seed({ rutinas: [entry('r1')], activeRutinaId: 'r1', sessions: [done('b')] });
    expect((await make(cloud.client()).beginSetup()).status).toBe('synced');
    expect(ids(await listSessions())).toEqual(['b']);
    expect((await readAllForBackup()).activeRutinaId).toBe('r1');
  });

  it('always asks before phone data that was synced with another account goes up, also into an empty cloud (AC23)', async () => {
    await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    cloud.log.length = 0;
    const engine = make(cloud.client('acc_2', { syncEnabled: true }));

    expect((await engine.syncNow()).status).toBe('not-set-up');
    expect(await engine.beginSetup()).toMatchObject({ status: 'confirm', otherAccount: true, cloud: { rutinas: 0, sessions: 0 } });
    expect(cloud.log).toEqual(['get']);

    await engine.confirmSetup();
    expect(ids(cloud.data('acc_2').sessions)).toEqual(['a']);
    // and the earlier account is no longer set up (D13)
    expect((await make(cloud.client('acc_1')).syncNow()).status).toBe('not-set-up');
  });
});

describe('after leaving an account (D13)', () => {
  it.each([
    ['turning sync off', (engine) => engine.turnOff()],
    [
      'account deletion',
      async (engine, client) => {
        await engine.pull();
        await client.deleteAccount();
      },
    ],
  ])('still asks before another account gets the data after %s (AC23)', async (_, leave) => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    await leave(await phoneWith(client, done('a')), client);
    cloud.log.length = 0;
    const engine = make(cloud.client('acc_2', { syncEnabled: true }));

    expect(await engine.beginSetup()).toMatchObject({ status: 'confirm', otherAccount: true });
    expect(cloud.log).toEqual(['get']);
  });
});

describe('phones and watch', () => {
  it('a watch workout reaches History and survives the next upload; a second sync uploads nothing (AC7)', async () => {
    const engine = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    cloud.watchPush(done('w', { heartRate: { avg: 130 }, durationSec: 900 }));
    await saveSession(done('a2'));

    expect((await engine.syncNow()).status).toBe('synced');

    expect((await listSessions()).find((s) => s.id === 'w')).toMatchObject({ source: 'watch', durationSec: 900 });
    expect(ids(cloud.data().sessions)).toEqual(['a', 'a2', 'w']);
    cloud.log.length = 0;
    await engine.syncNow();
    expect(cloud.log).toEqual(['get']);
  });

  it('an active watch session is uploaded but is not the workout in progress (AC9)', async () => {
    const engine = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    cloud.watchPush(running('w'));
    await engine.syncNow();
    expect(await getActiveSession()).toBeNull();
    expect(ids(await listSessions())).toEqual(['a']);
    expect(ids(cloud.data().sessions)).toEqual(['a', 'w']);
  });

  it('a deletion stays, reaches the other phone and outlives a watch re-push (AC11)', async () => {
    const engineA = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'), done('keep'));
    const B = usePhone(newPhone());
    const engineB = make(cloud.client());
    await setUp(engineB);

    usePhone(A);
    await deleteSessions(['a']);
    await engineA.syncNow();
    usePhone(B);
    await engineB.syncNow();
    expect(ids(await listSessions())).toEqual(['keep']);

    cloud.watchPush(done('a'));
    await engineB.syncNow();
    usePhone(A);
    await engineA.syncNow();
    expect(ids(await listSessions())).toEqual(['keep']);
    expect(ids(cloud.data().sessions)).toEqual(['keep']);
  });

  it('a restore on one phone outranks a deletion another phone has not uploaded yet (AC24)', async () => {
    const engineA = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    const backup = await readAllForBackup();
    const B = usePhone(newPhone());
    const engineB = make(cloud.client());
    await setUp(engineB);
    await deleteSessions(['a']); // B, not uploaded

    usePhone(A);
    await new Promise((r) => setTimeout(r, 5)); // the restore is later than the deletion
    await restoreFromBackup(backup);
    await engineA.syncNow();
    usePhone(B);
    await engineB.syncNow();

    expect(ids(cloud.data().sessions)).toEqual(['a']);
    expect(ids(await listSessions())).toEqual(['a']);
  });
});

describe('restore with sync on', () => {
  it('keeps the file’s active routine and settings over later cloud changes (AC24)', async () => {
    cloud.seed({ rutinas: [entry('r1'), entry('r2', { seq: 2 })], activeRutinaId: 'r1' });
    const engine = await phoneWith(cloud.client());
    const backup = await readAllForBackup();
    cloud.seed({ ...cloud.data(), activeRutinaId: 'r2', settings: { [UI_LANG_KEY]: 'en' } });

    await restoreFromBackup(backup);
    localStorage.setItem(UI_LANG_KEY, 'be'); // RestoreSheet writes the file's settings after the db
    await engine.syncNow();

    expect((await readAllForBackup()).activeRutinaId).toBe('r1');
    expect(cloud.data().activeRutinaId).toBe('r1');
    expect(localStorage.getItem(UI_LANG_KEY)).toBe('be');
    expect(cloud.data().settings[UI_LANG_KEY]).toBe('be');
  });
});

describe('concurrency and failure', () => {
  it('uploads a change made during the upload without another trigger (AC16)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    await saveSession(done('a2'));
    const real = client.pushSnapshot.getMockImplementation();
    client.pushSnapshot.mockImplementationOnce(async (...args) => {
      const meta = await real(...args);
      await saveSession(done('a3'));
      return meta;
    });

    await engine.syncNow();

    expect(ids(cloud.data().sessions)).toEqual(['a', 'a2', 'a3']);
  });

  it('runs again for a change made as a run ends (AC16)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    client.fetchSnapshot.mockClear();
    let signalled = false;
    engine.subscribe(() => {
      if (engine.getState().running || signalled) return;
      signalled = true;
      // what db.js signals after a write, in the last moment of the run; the scheduler then joins it
      emitLocalChange();
      void engine.syncNow();
    });

    await engine.syncNow();

    await vi.waitFor(() => expect(client.fetchSnapshot).toHaveBeenCalledTimes(2));
  });

  it('never publishes a failure while still running (AC19)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    const seen = [];
    engine.subscribe(() => seen.push({ ...engine.getState() }));
    client.fail.fetchSnapshot = 'backend_unavailable';

    await engine.syncNow();

    expect(seen.filter((s) => s.running && s.error)).toEqual([]);
    expect(seen.at(-1)).toMatchObject({ running: false, error: 'offline' });
  });

  it('keeps an exercise completed while the download was in flight (AC15)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, running('a'));
    cloud.watchPush(done('w'));
    const real = client.fetchSnapshot.getMockImplementation();
    client.fetchSnapshot.mockImplementationOnce(async () => {
      const snapshot = await real();
      await saveSession(running('a', { exercises: [lifted(50, '2026-12-02T09:30:00.000Z')] }));
      return snapshot;
    });

    await engine.syncNow();

    expect((await getActiveSession()).exercises[0].weightUsed).toBe(50);
    expect(cloud.data().sessions.find((s) => s.id === 'a').exercises[0].weightUsed).toBe(50);
    expect(ids(await listSessions())).toContain('w');
  });

  it('applies nothing when the write fails half way (AC15)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    // A function cannot be structured-cloned: the put of the second record throws inside the transaction.
    const real = client.fetchSnapshot.getMockImplementation();
    client.fetchSnapshot.mockImplementation(async () => {
      const snapshot = await real();
      snapshot.data.sessions.push(done('ok'), done('boom', { bad: () => {} }));
      return snapshot;
    });
    const before = await readAllForBackup();

    expect((await engine.syncNow()).status).toBe('failed');

    expect(await readAllForBackup()).toEqual(before);
  });

  it('merges and retries on 412 without losing either side (AC18)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    await saveSession(done('a2'));
    const real = client.pushSnapshot.getMockImplementation();
    client.pushSnapshot.mockImplementationOnce(async (...args) => {
      cloud.watchPush(done('w'));
      return real(...args);
    });

    expect((await engine.syncNow()).status).toBe('synced');
    expect(ids(cloud.data().sessions)).toEqual(['a', 'a2', 'w']);
    expect(ids(await listSessions())).toEqual(['a', 'a2', 'w']);
  });

  it('gives up after three 412s and uploads at the next run (AC18)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    await saveSession(done('a2'));
    const real = client.pushSnapshot.getMockImplementation();
    let n = 0;
    client.pushSnapshot.mockImplementation(async (...args) => {
      cloud.watchPush(done(`w${(n += 1)}`));
      return real(...args);
    });
    client.pushSnapshot.mockClear();

    expect((await engine.syncNow()).status).toBe('failed');
    expect(client.pushSnapshot).toHaveBeenCalledTimes(3);

    client.pushSnapshot.mockImplementation(real);
    expect((await engine.syncNow()).status).toBe('synced');
    expect(ids(cloud.data().sessions)).toContain('a2');
  });

  it('offline keeps local data and a new engine uploads the change later (AC17)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    const synced = (await engine.getState()).lastSyncedAt;
    await saveSession(done('a2'));
    client.fail.fetchSnapshot = 'backend_unavailable';

    expect((await engine.syncNow()).status).toBe('offline');
    expect(await engine.getState()).toMatchObject({ error: 'offline', lastSyncedAt: synced });
    expect(ids(await listSessions())).toEqual(['a', 'a2']);

    delete client.fail.fetchSnapshot;
    const restarted = make(client);
    expect((await restarted.syncNow()).status).toBe('synced');
    expect(ids(cloud.data().sessions)).toEqual(['a', 'a2']);
    expect((await restarted.getState()).error).toBeNull();
  });

  it('does not apply or overwrite a newer format (AC14)', async () => {
    const engine = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    cloud.seed({ sessions: [done('z')] }, { formatVersion: 2 });
    cloud.log.length = 0;

    expect((await engine.syncNow()).status).toBe('update-needed');
    expect(cloud.log).toEqual(['get']);
    expect(ids(await listSessions())).toEqual(['a']);
  });

  it('after 413 retries only once something changed here (AC20)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    await saveSession(done('a2'));
    client.fail.pushSnapshot = 'snapshot_too_large';
    expect((await engine.syncNow()).status).toBe('full');
    client.pushSnapshot.mockClear();

    expect((await engine.syncNow()).status).toBe('full');
    expect(client.pushSnapshot).not.toHaveBeenCalled();

    delete client.fail.pushSnapshot;
    await deleteSessions(['a']);
    expect((await engine.syncNow()).status).toBe('synced');
  });

  it.each([
    ['sync_not_enabled', 'off-elsewhere'],
    ['plus_required', 'plus'],
    ['session_expired', 'session-ended'],
  ])('%s: never re-enables and leaves local data (AC21)', async (code, status) => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    client.setSyncEnabled.mockClear();
    client.fail.fetchSnapshot = code;

    expect((await engine.syncNow()).status).toBe(status);
    expect(client.setSyncEnabled).not.toHaveBeenCalled();
    expect(ids(await listSessions())).toEqual(['a']);
  });
});

describe('who is asked for nothing (AC16)', () => {
  it('makes no request when signed out or with sync off', async () => {
    await saveSession(done('a'));
    const off = cloud.client('acc_1', { syncEnabled: false });
    expect((await make(off).syncNow()).status).toBe('off');
    off.signOutNow();
    expect((await make(off).syncNow()).status).toBe('signed-out');
    expect(cloud.log).toEqual([]);
  });

  it('runs one at a time: two calls share one download', async () => {
    const engine = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    cloud.log.length = 0;
    await Promise.all([engine.syncNow(), engine.syncNow()]);
    expect(cloud.log).toEqual(['get']);
  });
});

describe('turning off and account deletion', () => {
  it('downloads and merges, then deletes at once (AC22)', async () => {
    const engine = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    cloud.watchPush(done('w'));
    cloud.log.length = 0;

    expect((await engine.turnOff()).status).toBe('off');

    expect(cloud.log.filter((c) => c !== 'account')).toEqual(['get', 'disable']);
    expect(ids(await listSessions())).toEqual(['a', 'w']);
  });

  it('a failed delete downloads again on retry; a failed download deletes only when told to (AC22)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const engine = await phoneWith(client, done('a'));
    client.fail.setSyncEnabled = 'internal';
    await expect(engine.turnOff()).rejects.toMatchObject({ code: 'internal' });
    delete client.fail.setSyncEnabled;
    cloud.watchPush(done('w'));
    client.fail.fetchSnapshot = 'backend_unavailable';
    cloud.log.length = 0;

    expect((await engine.turnOff()).status).toBe('download-failed');
    expect(cloud.log).not.toContain('disable');

    delete client.fail.fetchSnapshot;
    await engine.turnOff();
    expect(ids(await listSessions())).toContain('w');

    client.fail.fetchSnapshot = 'backend_unavailable';
    expect((await engine.turnOff({ anyway: true })).status).toBe('off');
  });

  it('pull downloads and merges without uploading (AC23)', async () => {
    const engine = await phoneWith(cloud.client('acc_1', { syncEnabled: true }), done('a'));
    cloud.watchPush(done('w'));
    await saveSession(done('a2'));
    cloud.log.length = 0;

    await engine.pull();

    expect(cloud.log).toEqual(['get']);
    expect(ids(await listSessions())).toEqual(['a', 'a2', 'w']);
  });

  it('the same routine entry keeps its id on phone and cloud', async () => {
    const saved = await saveRutinaEntry(entry('x').rutina);
    await phoneWith(cloud.client('acc_1', { syncEnabled: true }));
    expect(ids(cloud.data().rutinas)).toEqual([saved.id]);
  });
});
