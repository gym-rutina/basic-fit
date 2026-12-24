import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import {
  DB_NAME,
  saveSession,
  deleteSessions,
  deleteRutina,
  deleteAndActivateRutina,
  saveRutinaEntry,
  getActiveSession,
  listSessions,
  readAllForBackup,
  restoreFromBackup,
} from './db.js';
import { buildBackup, parseBackup } from './backupFormat.js';
import { resetDb } from '../test-utils/db.js';
import { entry, done, running, ids } from '../test-utils/syncFixtures.js';

/** cloud-sync tech-plan §2 — DB 5→6 and what the data layer records. */

beforeEach(async () => {
  await resetDb();
});

const marks = async () => (await readAllForBackup()).marks ?? { sessions: {}, rutinas: {} };
const isInstant = (s) => !Number.isNaN(Date.parse(s));

describe('DB version 6', () => {
  it('upgrades a version-5 database keeping its records', async () => {
    const old = await openDB(DB_NAME, 5, {
      upgrade(db) {
        db.createObjectStore('activeRutina', { keyPath: 'key' });
        const s = db.createObjectStore('sessions', { keyPath: 'id' });
        s.createIndex('by-status', 'status');
        s.createIndex('by-startedAt', 'startedAt');
        db.createObjectStore('lastWeights', { keyPath: 'exerciseKey' });
        db.createObjectStore('clubEquipment', { keyPath: 'clubId' });
        db.createObjectStore('rutinas', { keyPath: 'id' });
        db.createObjectStore('reportOutbox', { keyPath: 'key' });
      },
    });
    await old.put('sessions', done('a'));
    old.close();

    expect(ids(await listSessions())).toEqual(['a']);

    const now = await openDB(DB_NAME);
    const { version } = now;
    const stores = [...now.objectStoreNames];
    now.close(); // before asserting: an open connection would block the next reset
    expect(version).toBe(6);
    expect(stores).toEqual(expect.arrayContaining(['marks', 'syncState']));
  });
});

describe('every delete path writes a mark (AC11)', () => {
  it('deleteSessions', async () => {
    await saveSession(done('a'));
    await deleteSessions(['a']);
    const mark = (await marks()).sessions.a;
    expect(mark.state).toBe('deleted');
    expect(isInstant(mark.at)).toBe(true);
  });

  it('deleteRutina and deleteAndActivateRutina', async () => {
    const one = await saveRutinaEntry(entry('x').rutina);
    const two = await saveRutinaEntry(entry('y').rutina);
    const three = await saveRutinaEntry(entry('z').rutina);
    await deleteRutina(one.id);
    await deleteAndActivateRutina(two.id, three.id);
    const { rutinas } = await marks();
    expect(rutinas[one.id].state).toBe('deleted');
    expect(rutinas[two.id].state).toBe('deleted');
    expect(rutinas[three.id]).toBeUndefined();
  });
});

describe('watch sessions and finished sessions', () => {
  it('an active watch session is neither the workout in progress nor listed (AC9)', async () => {
    await saveSession(running('w', { source: 'watch' }));
    expect(await getActiveSession()).toBeNull();
    expect(await listSessions()).toEqual([]);
    expect(ids((await readAllForBackup()).sessions)).toEqual(['w']);
  });

  it('a stale active copy does not overwrite a finished or deleted session (AC8)', async () => {
    await saveSession(done('a'));
    await saveSession(running('a'));
    expect(await getActiveSession()).toBeNull();

    await saveSession(running('b'));
    await deleteSessions(['b']);
    await saveSession(running('b'));
    expect(ids(await listSessions())).toEqual(['a']);
  });
});

describe('backup and restore', () => {
  const file = (data) => ({ rutinas: [], activeRutinaId: null, sessions: [], lastWeights: [], ...data });

  it('restoring marks every restored item as restored, after an earlier deletion (AC24)', async () => {
    await saveSession(done('a'));
    await deleteSessions(['a']);
    const deletedAt = (await marks()).sessions.a.at;

    await restoreFromBackup(file({ rutinas: [entry('r1')], sessions: [done('a')] }));

    const after = await marks();
    expect(after.sessions.a.state).toBe('restored');
    expect(Date.parse(after.sessions.a.at)).toBeGreaterThanOrEqual(Date.parse(deletedAt));
    expect(after.rutinas.r1.state).toBe('restored');
  });

  it('keeps the marks of items the file does not have', async () => {
    await saveSession(done('gone'));
    await deleteSessions(['gone']);
    await restoreFromBackup(file({ sessions: [done('a')] }));
    expect((await marks()).sessions.gone.state).toBe('deleted');
  });

  it('a new backup carries the marks and an old one still restores (AC25)', async () => {
    await saveSession(done('gone'));
    await deleteSessions(['gone']);
    const built = buildBackup({ db: await readAllForBackup(), settings: {}, appVersion: '1' });
    expect(built.formatVersion).toBe(1);
    expect(built.data.marks.sessions.gone.state).toBe('deleted');
    expect(parseBackup(JSON.stringify(built)).ok).toBe(true);

    await resetDb();
    const old = buildBackup({ db: file({ sessions: [done('a')] }), settings: {}, appVersion: '1' });
    expect(old.data.marks).toBeUndefined();
    await restoreFromBackup(old.data);
    expect(ids(await listSessions())).toEqual(['a']);
    expect((await marks()).sessions.a.state).toBe('restored');
  });
});
