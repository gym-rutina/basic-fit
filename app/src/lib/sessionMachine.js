import { newId } from './uuid.js';

/**
 * Session lifecycle: starting a session. lib/db.js persists whatever the
 * reducer returns; the caller (screens/ActiveSessionScreen.jsx via App.jsx)
 * owns the "at most one active session" business rule (tech-plan.md) — this
 * module has no opinion on that.
 *
 * START is not a reducer action — starting a session means calling
 * createSession() directly (it returns a full new session object) and
 * persisting it. The transitions on an existing session (COMPLETE_EXERCISE,
 * UNDO_EXERCISE, FINISH, ABANDON, RESUME) are the pure reducer in
 * sessionReducer.js, re-exported at the bottom of this file. createSession
 * stays here because it mints an id (uuid.js): it is PWA-only and never part
 * of contract/session-core/.
 */

/**
 * Starts a new active session for a day. `exercises` is that day's
 * exercises (rutina.days[dayIndex].exercises).
 *
 * multi-rutina-library D-C — two things are now SNAPSHOTTED at creation:
 *
 * 1. `attribution` (optional 5th param): { rutinaId, rutinaName, phaseName,
 *    phaseNumber } stamped top-level on the session. AC12: the rutinaId never
 *    changes afterwards — activating or deleting library entries never
 *    touches it; Historial resolves deleted origins from the denormalised
 *    display fields (OQ-6). Legacy call sites without the param still work —
 *    the fields simply stay undefined (the v3→v4 migration backfilled all
 *    pre-feature rows, so undefined can only mean "created by a caller that
 *    chose not to attribute").
 * 2. Per-exercise planned volume: `sets`/`reps` are copied onto each tracking
 *    record UNCONDITIONALLY (even when attribution is absent). This is the C2
 *    root-cause fix: buildSessionVolumes previously had to join against the
 *    ACTIVE rutina to know a historical session's sets×reps, which zeroed out
 *    every cross-rutina bar. rest/technique stay join-at-render — only the
 *    numbers progress charts need travel with the record.
 */
export function createSession(dayLabel, dayIndex, exercises, now, attribution) {
  const a = attribution || {};
  return {
    id: newId(),
    dayLabel,
    dayIndex,
    status: 'active',
    startedAt: now,
    endedAt: null,
    rutinaId: a.rutinaId,
    rutinaName: a.rutinaName,
    phaseName: a.phaseName,
    phaseNumber: a.phaseNumber,
    exercises: exercises.map((ex) => ({
      equipmentId: ex.equipmentId,
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      weightUsed: null,
      difficulty: null,
      completedAt: null,
    })),
  };
}

// The reducer half lives in sessionReducer.js (zero imports, so
// contract/session-core/ can be generated from it). Re-exported here so
// every importer keeps this one path.
export { sessionReducer, MAX_NOTES_LENGTH } from './sessionReducer.js';
