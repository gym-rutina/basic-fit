import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../../design-system/components/primitives/Icon.jsx';
import { Button } from '../../../design-system/components/primitives/Button.jsx';
import { ConfirmSheet } from '../components/ConfirmSheet.jsx';
import { PageShell } from '../components/PageShell.jsx';
import { ExerciseLogCard } from '../components/session/ExerciseLogCard.jsx';
import { sessionReducer } from '../lib/sessionMachine.js';
import { getActiveRutina, getActiveSession, saveSession, deleteSessions } from '../lib/db.js';
import { useSyncActive } from '../lib/sync/SyncProvider.jsx';
import { onDataChanged } from '../lib/sync/events.js';
import { readClub } from '../lib/clubStorage.js';
import { useClubExclusions } from '../lib/useClubExclusions.js';
import { enqueueImplicitPresent } from '../lib/reportOutbox.js';
import { isReportable } from '../lib/equipmentReports.js';
import { difficultyLabel } from '../lib/difficulty.js';
import { Z } from '../lib/zLayers.js';
import { useI18n } from '../i18n/index.js';

/**
 * Joins this day's prescription (rutina) with the session's tracking record
 * by **index** (createSession writes a parallel array). Matching by
 * equipmentId alone breaks when a day repeats a machine or the rutina grew
 * after the session started — the card still renders, but COMPLETE could not
 * find a track and crashed on `completedEx.name`.
 */
function mergeExercises(rutinaExercises, sessionExercises) {
  return rutinaExercises.map((rx, index) => {
    const tracking = sessionExercises[index] || {};
    return {
      ...rx,
      exerciseIndex: index,
      weightUsed: tracking.weightUsed ?? null,
      difficulty: tracking.difficulty ?? null,
      completedAt: tracking.completedAt ?? null,
      // `loggedNotes`, not `notes`: the spread above may already carry the
      // rutina's own prescription fields, and the user's private note must never
      // shadow (or be shadowed by) one (club-equipment-reporting AC16).
      loggedNotes: tracking.notes ?? '',
    };
  });
}

export function ActiveSessionScreen({ onSessionEnded }) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [rutina, setRutina] = useState(undefined);
  const [session, setSession] = useState(undefined); // undefined = loading, null = none found
  const [expandedIndex, setExpandedIndex] = useState(null);
  const [showEndDialog, setShowEndDialog] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [discardBusy, setDiscardBusy] = useState(false);
  const [discardError, setDiscardError] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const [deletedElsewhere, setDeletedElsewhere] = useState(false);
  const syncActive = useSyncActive();

  // club-equipment-reporting: read once, like CatalogScreen (nothing on this
  // screen changes the club). The hook is called ONCE, here at the top —
  // BEFORE the early return below (rules of hooks) — so «No está» writes the
  // very exclusions the Settings overlay and the Catálogo chip write, and
  // reports them with method "session".
  const [club] = useState(() => readClub());
  const clubId = club?.clubId ?? null;
  const { excludedIds, exclude, include } = useClubExclusions(clubId, { method: 'session' });
  // Machines reported via «No está» during this visit — drives the sheet's
  // one-tap-final confirmation state (not persisted: the exclusion is).
  const [reportedIds, setReportedIds] = useState(() => new Set());
  // AC3: at most one implicit present-report per equipment per session.
  const implicitSent = useRef(new Set());

  // ONE stable `reporting` object for every card (club-equipment-reporting).
  // Built here, ABOVE the early return (rules of hooks), from state plus the
  // hook's stable `exclude`/`include`; the leaves forward it as-is.
  const reporting = useMemo(
    () => ({
      clubId,
      excludedIds,
      reportedIds,
      // «No está»: the hook applies + persists the exclusion and enqueues the
      // absent report (AC2).
      onNotHere: (equipmentId) => {
        exclude(equipmentId);
        setReportedIds((prev) => new Set(prev).add(equipmentId));
      },
      // Undo of the report just made: the SAME hook's `include` (one mutation
      // path, AC10) restores the machine locally and reports it present,
      // replacing the pending absent report in the outbox (keyed
      // club|equipment). Dropping the id from `reportedIds` brings the report
      // action back.
      onUndo: (equipmentId) => {
        include(equipmentId);
        setReportedIds((prev) => {
          const next = new Set(prev);
          next.delete(equipmentId);
          return next;
        });
      },
    }),
    [clubId, excludedIds, reportedIds, exclude, include]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([getActiveRutina(), getActiveSession()]).then(([activeRutina, activeSession]) => {
      if (cancelled) return;
      setRutina(activeRutina ? activeRutina.rutina : null);
      setSession(activeSession);
      if (activeSession && activeRutina) {
        const day = activeRutina.rutina.days[activeSession.dayIndex] || { exercises: [] };
        const merged = mergeExercises(day.exercises, activeSession.exercises);
        const firstPending = merged.find((e) => !e.completedAt);
        setExpandedIndex(firstPending ? firstPending.exerciseIndex : null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Saves made from this screen: how many, and the latest one.
  const edits = useRef(0);
  const saving = useRef(Promise.resolve());

  // A sync changed the data under this screen (AC15): re-read the session. The rutina shown and
  // anything typed stay as they are.
  const sessionId = session?.id;
  useEffect(() => {
    if (!sessionId) return undefined;
    let cancelled = false;
    // A read that an edit overtook is stale: drop it and read again once that edit is saved.
    const reread = () => {
      const seen = edits.current;
      saving.current.then(getActiveSession).then((next) => {
        if (cancelled) return;
        if (seen !== edits.current) reread();
        else if (next?.id === sessionId) setSession(next);
        else navigate('/', { replace: true });
      });
    };
    const off = onDataChanged(({ deletedActiveId }) => {
      if (deletedActiveId === sessionId) {
        setShowEndDialog(false);
        setShowDiscardConfirm(false);
        setDeletedElsewhere(true);
        return;
      }
      reread();
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [sessionId, navigate]);

  const day = rutina && session ? rutina.days[session.dayIndex] : null;
  const merged = useMemo(() => (day && session ? mergeExercises(day.exercises, session.exercises) : []), [day, session]);
  const doneCount = merged.filter((e) => e.completedAt).length;
  const total = merged.length;
  const firstPendingIndex = merged.find((e) => !e.completedAt)?.exerciseIndex ?? null;
  // active-session-finish-button AC7/AC9: a zero-exercise day must never
  // present as "trivially finished" (0 === 0), so `total > 0` gates this
  // before the count comparison. Single source of truth for both the inline
  // Finish CTA below and which ConfirmSheet outcome pair gets passed.
  const isFullyComplete = total > 0 && doneCount === total;

  // Defensive guard: /session is only reachable via Start/Resume (ux-design.md
  // States Matrix) — if there's genuinely no active session, don't render a
  // broken screen, send the user back to Home.
  useEffect(() => {
    if (session === null) navigate('/', { replace: true });
  }, [session, navigate]);

  if (!rutina || !session || !day) {
    return null;
  }

  // Every mutation (complete, undo, finish, abandon) must refresh the
  // shell-level active-session state, not just the terminal ones — otherwise
  // SessionInProgressBanner and Inicio keep showing the done/total count
  // from whenever the shell last loaded, and other screens only pick up a
  // freshly-completed exercise after a full page reload remounts the shell.
  function persist(next) {
    setSession(next);
    edits.current += 1;
    const saved = saveSession(next);
    // A failed save must not stop later re-reads.
    saving.current = saved.catch(() => {});
    saved.then(() => {
      onSessionEnded && onSessionEnded();
    });
  }

  /**
   * AC3/AC4/D10 — the IMPLICIT present-report: silent, no UI. Only with a
   * selected club, a resolved catalog machine, exclusions loaded and the
   * machine NOT locally excluded (never contradict the user's overlay); at
   * most once per equipment per session (ref for this visit, plus the
   * persisted record so a remount cannot re-send for a machine already logged).
   * Fire-and-forget: it can neither throw into nor delay the completion (AC8).
   */
  function noteImplicitPresent(equipmentId, exerciseIndex) {
    if (!clubId || !excludedIds || excludedIds.has(equipmentId)) return;
    if (!isReportable({ clubId, equipmentId })) return;
    if (implicitSent.current.has(equipmentId)) return;
    implicitSent.current.add(equipmentId);
    const alreadyLogged = session.exercises.some(
      (e, i) => i !== exerciseIndex && e && e.equipmentId === equipmentId && e.completedAt
    );
    if (alreadyLogged) return;
    try {
      Promise.resolve(enqueueImplicitPresent({ clubId, equipmentId })).catch(() => {});
    } catch {
      // AC8: never blocks completing the exercise.
    }
  }

  function handleComplete({ exerciseIndex, equipmentId, name, weightUsed, difficulty, notes }) {
    const now = new Date().toISOString();
    const next = sessionReducer(session, {
      type: 'COMPLETE_EXERCISE',
      exerciseIndex,
      equipmentId,
      name,
      weightUsed,
      difficulty,
      notes,
      now,
    });
    persist(next);
    noteImplicitPresent(equipmentId, exerciseIndex);

    const completedEx = next.exercises[exerciseIndex];
    const label = completedEx?.name || name || '';
    const diffLabel = difficultyLabel(difficulty, t).toLowerCase();
    setAnnouncement(
      weightUsed != null
        ? t('session.completedAnnouncementWithWeight', { label, weight: weightUsed, difficulty: diffLabel })
        : t('session.completedAnnouncementNoWeight', { label, difficulty: diffLabel })
    );

    const nextMerged = mergeExercises(day.exercises, next.exercises);
    const nextPending = nextMerged.find((e) => !e.completedAt);
    setExpandedIndex(nextPending ? nextPending.exerciseIndex : null);
  }

  function handleUndo(exerciseIndex) {
    const next = sessionReducer(session, { type: 'UNDO_EXERCISE', exerciseIndex });
    persist(next);
    setExpandedIndex(exerciseIndex);
  }

  function handleFinish() {
    const next = sessionReducer(session, { type: 'FINISH', now: new Date().toISOString() });
    persist(next);
    setShowEndDialog(false);
    navigate('/');
  }

  function handleAbandon() {
    const next = sessionReducer(session, { type: 'ABANDON', now: new Date().toISOString() });
    persist(next);
    setShowEndDialog(false);
    navigate('/');
  }

  /**
   * Discard is a hard DELETE, never a sessionMachine transition (tech-plan.md
   * Decision 2 — the reducer returns a session object; discard produces
   * none). On failure the sheet stays open and we do NOT navigate — the
   * user must never land on Inicio believing an untouched session was
   * discarded (mockups.md Screen B″).
   */
  async function handleDiscard() {
    setDiscardBusy(true);
    setDiscardError(null);
    try {
      await deleteSessions([session.id]);
      setShowDiscardConfirm(false);
      onSessionEnded && onSessionEnded();
      navigate('/');
    } catch {
      setDiscardBusy(false);
      setDiscardError(t('session.discardError'));
    }
  }

  return (
    <PageShell bottomPad="calc(var(--tab-bar-height) + env(safe-area-inset-bottom, 0px) + var(--space-6))">
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div style={{ position: 'sticky', top: 0, zIndex: Z.sticky, background: 'var(--bf-white)', borderBottom: '1px solid var(--border-default)', paddingBlock: 'var(--space-4)', paddingInline: 'var(--page-pad-x)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <button aria-label={t('session.endSessionTitle')} onClick={() => setShowEndDialog(true)} style={{ all: 'unset', cursor: 'pointer', color: 'var(--bf-ink)', padding: 8 }}>
            <Icon name="x" size={20} />
          </button>
          <div style={{ textAlign: 'center' }}>
            <div dir="auto" style={{ font: '700 15px/1.2 var(--font-sans)', color: 'var(--bf-ink)' }}>{session.dayLabel}</div>
            <div style={{ font: 'var(--text-body-sm)', color: 'var(--text-muted)' }}>
              {t('common.completedOfSpaced', { done: doneCount, total })}
            </div>
          </div>
          <span style={{ width: 36 }} />
        </div>
        <div style={{ height: 4, background: 'var(--bf-grey-2)', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: (total ? (doneCount / total) * 100 : 0) + '%', background: 'var(--bf-purple)', transition: 'width var(--motion-base)' }} />
        </div>
      </div>

      <div style={{ paddingBlock: 'var(--space-4)', paddingInline: 'var(--page-pad-x)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
        {merged.map((ex) => (
          <ExerciseLogCard
            key={ex.exerciseIndex + '-' + (ex.equipmentId ?? 'x')}
            ex={ex}
            isExpanded={expandedIndex === ex.exerciseIndex}
            isNextPending={firstPendingIndex === ex.exerciseIndex}
            onToggle={() => setExpandedIndex(expandedIndex === ex.exerciseIndex ? null : ex.exerciseIndex)}
            onComplete={handleComplete}
            onUndo={handleUndo}
            extraEquipment={rutina.extraEquipment}
            reporting={reporting}
          />
        ))}
        {isFullyComplete && (
          <Button variant="primary" onClick={handleFinish}>
            <Icon name="check" size={16} /> {t('session.finishAction')}
          </Button>
        )}
      </div>

      {showEndDialog && (
        <ConfirmSheet
          title={t('session.endSessionTitle')}
          description={t('session.endSessionDesc', { done: doneCount, total })}
          primaryLabel={isFullyComplete ? t('session.finishAction') : undefined}
          onPrimary={isFullyComplete ? handleFinish : undefined}
          secondaryLabel={!isFullyComplete ? t('session.finishIncompleteAction') : undefined}
          onSecondary={!isFullyComplete ? handleAbandon : undefined}
          cancelLabel={t('common.cancel')}
          onCancel={() => setShowEndDialog(false)}
          destructiveAction={{
            label: t('session.discardWithoutSaving'),
            onClick: () => {
              setShowEndDialog(false);
              setDiscardError(null);
              setShowDiscardConfirm(true);
            },
          }}
        />
      )}

      {deletedElsewhere && (
        <ConfirmSheet
          title={t('sync.deleted.title')}
          description={t('sync.deleted.body')}
          primaryLabel={t('sync.deleted.ok')}
          onPrimary={() => {
            onSessionEnded && onSessionEnded();
            navigate('/');
          }}
        />
      )}

      {showDiscardConfirm && (
        <ConfirmSheet
          title={t('session.discardTitle')}
          description={syncActive ? `${t('session.discardBody')} ${t('sync.delete.also')}` : t('session.discardBody')}
          primaryLabel={discardBusy ? t('session.discardingLabel') : t('session.discardConfirm')}
          onPrimary={handleDiscard}
          cancelLabel={t('common.back')}
          onCancel={() => {
            setShowDiscardConfirm(false);
            setShowEndDialog(true);
          }}
          danger
          busy={discardBusy}
          error={discardError}
        />
      )}
    </PageShell>
  );
}
