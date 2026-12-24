import { describe, it, expect } from 'vitest';
import { mergeSync } from './merge.js';
import { envelope } from '../../test-utils/fakeCloud.js';
import { entry, done, running, lifted, ids } from '../../test-utils/syncFixtures.js';

/** cloud-sync tech-plan §3 — the pure merge (phone, cloud, last-synced) → result. */

const valid = (r) => ({ valid: !r?.broken, errors: [] });
const phone = (over = {}) => ({ rutinas: [], activeRutinaId: null, sessions: [], marks: { sessions: {}, rutinas: {} }, settings: {}, ...over });
const merge = (local, cloudData, base = null) =>
  mergeSync({ local: phone(local), cloud: cloudData ? envelope(cloudData) : null, base, validateRutina: valid });
const mark = (state, at) => ({ state, at });

describe('union (D1, D2, D5)', () => {
  it('keeps every routine and session of both sides on the phone and in the upload, with weights recomputed (AC2)', () => {
    const out = merge(
      { rutinas: [entry('r1')], activeRutinaId: 'r1', sessions: [done('a', { exercises: [lifted(30, '2026-12-02T09:10:00.000Z')] })] },
      { rutinas: [entry('r2')], activeRutinaId: 'r2', sessions: [done('b', { exercises: [lifted(45, '2026-12-03T09:10:00.000Z')] })], lastWeights: [{ exerciseKey: 'stale', weight: 1 }] }
    );
    for (const side of [out.local, out.data]) {
      expect(ids(side.rutinas)).toEqual(['r1', 'r2']);
      expect(ids(side.sessions)).toEqual(['a', 'b']);
      expect(side.activeRutinaId).toBe('r1');
    }
    expect(out.data.lastWeights.map((w) => w.weight)).toEqual([45]);
    expect(out.uploadNeeded).toBe(true);
  });

  it('a finished session beats the active copy from either side (AC8)', () => {
    expect(merge({ sessions: [running('a')] }, { sessions: [done('a')] }).local.sessions[0].status).toBe('completed');
    expect(merge({ sessions: [done('a')] }, { sessions: [running('a')] }).data.sessions[0].status).toBe('completed');
  });

  it('takes the cloud version of a watch session and keeps its fields', () => {
    const watch = { source: 'watch', heartRate: { avg: 120 }, durationSec: 1800 };
    const out = merge({ sessions: [done('w', { ...watch, durationSec: 5 })] }, { sessions: [done('w', watch)] });
    expect(out.local.sessions[0]).toMatchObject(watch);
  });

  it('takes the side that changed since the last sync, and the phone when both did (D2)', () => {
    const first = merge({ sessions: [running('a')] }, null);
    const changed = running('a', { dayLabel: 'cloud' });
    expect(merge({ sessions: [running('a')] }, { sessions: [changed] }, first.base).local.sessions[0].dayLabel).toBe('cloud');
    const both = merge({ sessions: [running('a', { dayLabel: 'phone' })] }, { sessions: [changed] }, first.base);
    expect(both.data.sessions[0].dayLabel).toBe('phone');
  });

  it('a second merge of its own result needs no upload', () => {
    const out = merge({ rutinas: [entry('r1')], activeRutinaId: 'r1', sessions: [done('a')] }, null);
    const again = mergeSync({ local: phone(out.local), cloud: envelope(out.data), base: out.base, validateRutina: valid });
    expect(again.uploadNeeded).toBe(false);
  });
});

describe('absence without a mark is not a deletion (D1, D3)', () => {
  const full = {
    rutinas: [entry('r1'), entry('r2', { seq: 2 })],
    activeRutinaId: 'r1',
    sessions: [done('a'), done('b')],
  };
  const partial = { rutinas: [entry('r1')], activeRutinaId: 'r1', sessions: [done('a')] };
  const base = merge(full, null).base;

  it.each([
    ['the cloud copy lacks', full, partial],
    ['the phone lacks', partial, full],
    ['there is no cloud copy for', full, null],
  ])('keeps a session and a routine that %s although both were synced before', (_, local, cloudData) => {
    const out = merge(local, cloudData, base);
    for (const side of [out.local, out.data]) {
      expect(ids(side.rutinas)).toEqual(['r1', 'r2']);
      expect(ids(side.sessions)).toEqual(['a', 'b']);
    }
  });
});

describe('workout in progress (D7, D8)', () => {
  it('keeps the phone workout as the only active one and leaves the other phone’s in the cloud (AC10)', () => {
    const out = merge({ sessions: [running('mine')] }, { sessions: [running('theirs')] });
    expect(out.local.sessions.filter((s) => s.status === 'active').map((s) => s.id)).toEqual(['mine']);
    expect(ids(out.data.sessions)).toEqual(['mine', 'theirs']);
  });

  it('adopts another phone’s workout only when this phone has none, never two', () => {
    const out = merge({}, { sessions: [running('x'), running('y', { startedAt: '2026-12-05T09:00:00.000Z' })] });
    expect(ids(out.local.sessions)).toEqual(['y']);
    expect(ids(out.data.sessions)).toEqual(['x', 'y']);
  });

  it('stores an active watch session without counting it as the phone’s workout (AC9)', () => {
    const out = merge({ sessions: [running('mine')] }, { sessions: [running('w', { source: 'watch' })] });
    expect(ids(out.local.sessions)).toEqual(['mine', 'w']);
  });
});

describe('deletion and restore marks (D3)', () => {
  const at1 = '2026-12-10T10:00:00.000Z';
  const later = '2026-12-10T09:30:00-01:00'; // 10:30Z: later than at1, though as a string it sorts before it

  it('a deletion removes the session and the routine on both sides and travels in data.marks (AC11)', () => {
    const marks = { sessions: { a: mark('deleted', at1) }, rutinas: { r2: mark('deleted', at1) } };
    const out = merge({ marks }, { sessions: [done('a')], rutinas: [entry('r2')] });
    expect(out.local.sessions).toEqual([]);
    expect(out.data.sessions).toEqual([]);
    expect(out.data.rutinas).toEqual([]);
    expect(out.data.marks.sessions.a).toEqual(mark('deleted', at1));
    expect(out.local.marks.rutinas.r2).toEqual(mark('deleted', at1));
  });

  it('a later restore cancels a deletion, comparing instants, not strings', () => {
    const out = merge(
      { sessions: [done('a')], marks: { sessions: { a: mark('restored', later) }, rutinas: {} } },
      { marks: { sessions: { a: mark('deleted', at1) }, rutinas: {} } }
    );
    expect(ids(out.data.sessions)).toEqual(['a']);
    expect(out.data.marks.sessions.a.state).toBe('restored');
  });

  it('a deletion made after a restore still wins (AC24)', () => {
    const out = merge(
      { marks: { sessions: { a: mark('deleted', later) }, rutinas: {} } },
      { sessions: [done('a')], marks: { sessions: { a: mark('restored', at1) }, rutinas: {} } }
    );
    expect(out.data.sessions).toEqual([]);
  });

  it('reports the deletion of the workout in progress here', () => {
    const out = merge({ sessions: [running('a')] }, { marks: { sessions: { a: mark('deleted', at1) }, rutinas: {} } });
    expect(out.deletedActiveId).toBe('a');
  });
});

describe('active routine and settings (D4, D6) (AC12)', () => {
  const both = [entry('r1'), entry('r2', { seq: 2 })];
  const base = merge({ rutinas: both, activeRutinaId: 'r1' }, null).base;

  it('takes the cloud’s active routine when only the cloud changed it', () => {
    expect(merge({ rutinas: both, activeRutinaId: 'r1' }, { rutinas: both, activeRutinaId: 'r2' }, base).local.activeRutinaId).toBe('r2');
  });

  it('keeps the phone’s when both changed or on the first sync, and takes the cloud’s when the phone has none', () => {
    expect(merge({ rutinas: both, activeRutinaId: 'r2' }, { rutinas: both, activeRutinaId: 'r1' }).data.activeRutinaId).toBe('r2');
    expect(merge({}, { rutinas: both, activeRutinaId: 'r2' }).local.activeRutinaId).toBe('r2');
  });

  it('keeps the phone’s settings and applies a cloud value only where the phone has none', () => {
    const out = merge({ settings: { 'rutina:uiLang': 'es' } }, { settings: { 'rutina:uiLang': 'en', extra: 'x' } });
    expect(out.local.settings['rutina:uiLang']).toBe('es');
    expect(out.local.settings.extra).toBe('x');
    expect(out.data.settings).toEqual({ 'rutina:uiLang': 'es', extra: 'x' });
  });
});

describe('what goes up and what stays (AC6, AC13)', () => {
  it('never uploads the club access link and leaves it on the phone', () => {
    const settings = { 'rutina:clubInviteUrl': 'https://club.example/i/secret' };
    const out = merge({ settings }, { settings: { 'rutina:clubInviteUrl': 'https://club.example/i/old' } });
    expect(JSON.stringify(out.data)).not.toContain('club.example');
    expect(out.local.settings['rutina:clubInviteUrl']).toBe(settings['rutina:clubInviteUrl']);
  });

  it('keeps unknown fields and keeps an unreadable routine in the cloud only', () => {
    const bad = entry('bad', { rutina: { broken: true } });
    const out = merge(
      { rutinas: [entry('r1')] },
      { rutinas: [bad, entry('r2', { colour: 'red' })], sessions: [done('b', { mood: 'good' })], futureField: { a: 1 } }
    );
    expect(ids(out.local.rutinas)).toEqual(['r1', 'r2']);
    expect(ids(out.data.rutinas)).toEqual(['bad', 'r1', 'r2']);
    expect(out.data.futureField).toEqual({ a: 1 });
    expect(out.data.rutinas.find((r) => r.id === 'r2').colour).toBe('red');
    expect(out.local.sessions[0].mood).toBe('good');
  });
});
