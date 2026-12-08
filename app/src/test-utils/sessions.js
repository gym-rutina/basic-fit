/**
 * Session fixtures shared by suites whose local builders were byte-for-byte the
 * same shape. Suites that need a DIFFERENT shape (backup records with
 * `rutinaId`, export payloads without `dayIndex`/`endedAt`, library entries)
 * keep their own builders on purpose — do not widen these defaults to fit them.
 */

/** A logged (done) exercise as stored in `session.exercises[]`. */
export function makeExercise(over = {}) {
  return {
    equipmentId: 'g3-s10',
    name: 'Prensa',
    weightUsed: 30,
    difficulty: 'normal',
    completedAt: '2026-07-06T09:10:00.000Z',
    ...over,
  };
}

/** A finished session with no logged exercises; pass `exercises`/`id`/… to override. */
export function makeSession(over = {}) {
  return {
    id: 's',
    dayLabel: 'Lunes',
    dayIndex: 0,
    status: 'completed',
    startedAt: '2026-07-06T09:00:00.000Z',
    endedAt: '2026-07-06T09:50:00.000Z',
    exercises: [],
    ...over,
  };
}

/**
 * The in-progress session the Active Session screen resumes: one not-yet-done
 * slot (`weightUsed`/`difficulty`/`completedAt` null) per planned exercise.
 */
export function makeActiveSession(planExercises, over = {}) {
  return makeSession({
    id: 'sess-1',
    status: 'active',
    startedAt: '2026-08-01T10:00:00.000Z',
    endedAt: null,
    exercises: planExercises.map(({ equipmentId, name }) =>
      makeExercise({ equipmentId, name, weightUsed: null, difficulty: null, completedAt: null })
    ),
    ...over,
  });
}
