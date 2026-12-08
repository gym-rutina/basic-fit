/**
 * Session transitions: pure reducer, no I/O. lib/db.js persists whatever this
 * returns; the caller (screens/ActiveSessionScreen.jsx via App.jsx) owns the
 * "at most one active session" business rule (tech-plan.md) — this module
 * has no opinion on that, it only executes the action it's given.
 *
 * Boundary rule: this module has ZERO imports. contract/session-core/ is
 * GENERATED from this file (scripts/build-contract.js, `npm run build:contract`)
 * so the watch and the backend apply the same transitions as the PWA — nothing
 * here may pull in the id generator, React, or db.js. Starting a session is
 * not a reducer action; sessionMachine.js builds the new record and
 * re-exports this reducer so importers keep one path.
 *
 * Actions: COMPLETE_EXERCISE, UNDO_EXERCISE, FINISH, ABANDON, RESUME.
 *
 * Exercise identity inside a session is the **index** in that day's exercise
 * list (parallel to rutina.days[dayIndex].exercises). Matching by equipmentId
 * alone is wrong when a day repeats a machine or when the active rutina grew
 * after the session was created — both caused "Marcar completado" to no-op
 * or crash on the second+ card.
 */

/** club-equipment-reporting D11 — a note is kept only when non-empty after trim. */
export const MAX_NOTES_LENGTH = 200;

function normalizeNotes(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, MAX_NOTES_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
}

function patchExerciseAt(session, exerciseIndex, patch, identity) {
  if (exerciseIndex < 0) return session;
  const exercises = session.exercises.slice();
  while (exercises.length <= exerciseIndex) {
    exercises.push({
      equipmentId: null,
      name: null,
      weightUsed: null,
      difficulty: null,
      completedAt: null,
    });
  }
  const prev = exercises[exerciseIndex] || {};
  exercises[exerciseIndex] = {
    ...prev,
    equipmentId: identity?.equipmentId ?? prev.equipmentId,
    name: identity?.name ?? prev.name,
    ...patch,
  };
  return { ...session, exercises };
}

export function sessionReducer(session, action) {
  switch (action.type) {
    case 'RESUME':
      // Hydrate from a persisted record — round-trips unchanged.
      return action.session;

    case 'COMPLETE_EXERCISE': {
      const next = patchExerciseAt(
        session,
        action.exerciseIndex,
        {
          weightUsed: action.weightUsed,
          difficulty: action.difficulty,
          completedAt: action.now,
        },
        { equipmentId: action.equipmentId, name: action.name }
      );
      // club-equipment-reporting AC16/D11: the textarea is authoritative on
      // completion — a real note is stored, an empty one REMOVES any note kept
      // from an undone earlier completion, and the key never exists otherwise
      // (so every existing record shape stays byte-identical). patchExerciseAt
      // hands back a fresh exercise object, so this never mutates the input.
      const done = next !== session ? next.exercises[action.exerciseIndex] : null;
      if (done) {
        const notes = normalizeNotes(action.notes);
        if (notes) done.notes = notes;
        else delete done.notes;
      }
      return next;
    }

    case 'UNDO_EXERCISE':
      // `notes` is deliberately NOT cleared: reopening the card re-fills the
      // textarea, exactly like weight and difficulty (ux-design S2 "restored").
      return patchExerciseAt(session, action.exerciseIndex, {
        weightUsed: null,
        difficulty: null,
        completedAt: null,
      });

    case 'FINISH':
      // Allowed with exercises still pending — "user ends early" (spec.md).
      return { ...session, status: 'completed', endedAt: action.now };

    case 'ABANDON':
      return { ...session, status: 'abandoned', endedAt: action.now };

    default:
      return session;
  }
}
