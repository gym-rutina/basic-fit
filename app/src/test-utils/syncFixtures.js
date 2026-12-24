/** cloud-sync — library entries and sessions shared by the sync suites. */

export const entry = (id, over = {}) => ({
  id,
  rutina: { schemaVersion: 1, program: { name: id }, days: [{ label: 'Lunes', exercises: [{ equipmentId: 'g3-s10', name: 'Prensa', sets: 3, reps: 10 }] }] },
  importedAt: '2026-12-01T00:00:00.000Z',
  seq: 1,
  ...over,
});

export const done = (id, over = {}) => ({
  id,
  status: 'completed',
  dayLabel: 'Lunes',
  dayIndex: 0,
  rutinaId: 'r1',
  startedAt: '2026-12-02T09:00:00.000Z',
  endedAt: '2026-12-02T10:00:00.000Z',
  exercises: [],
  ...over,
});

export const running = (id, over = {}) =>
  done(id, {
    status: 'active',
    endedAt: null,
    exercises: [{ equipmentId: 'g3-s10', name: 'Prensa', weightUsed: null, difficulty: null, completedAt: null }],
    ...over,
  });

export const lifted = (weightUsed, completedAt) => ({ equipmentId: 'g3-s10', name: 'Prensa', weightUsed, difficulty: 'normal', completedAt });

export const ids = (list) => list.map((x) => x.id).sort();
