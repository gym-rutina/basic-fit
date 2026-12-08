import React, { useEffect, useState } from 'react';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { DetailItem } from '../../../../design-system/components/primitives/DetailItem.jsx';
import { DifficultyPicker } from './DifficultyPicker.jsx';
import { EquipmentRow } from './EquipmentRow.jsx';
import { getLastWeight } from '../../lib/db.js';
import { difficultyLabel } from '../../lib/difficulty.js';
import { exerciseKey } from '../../lib/exerciseKey.js';
import { useI18n } from '../../i18n/index.js';

/**
 * Caption copy for the weight-input's four states (ux-design.md S1, AC19).
 * `isDone` is checked first and independently of `prefillState` — a
 * completed card shows ITS OWN logged value, never the lastWeights lookup,
 * so there is no "loading"/"empty" distinction to make once it is done.
 */
function prefillCaption(prefillState, isDone, t) {
  if (isDone) return t('session.weightRecorded');
  if (prefillState === 'loading') return t('session.weightSavedPerExercise');
  if (prefillState === 'filled') return t('session.weightPrefilled');
  return t('session.weightNoRecords');
}

/**
 * One exercise of the active session: collapsed summary row, and — when
 * expanded — set/rep details, equipment row, weight, difficulty, optional note
 * and the complete/undo actions. Language comes from useI18n(); `reporting` is
 * the screen's memoised club-reporting object, passed straight to EquipmentRow.
 */
export function ExerciseLogCard({ ex, isExpanded, isNextPending, onToggle, onComplete, onUndo, extraEquipment, reporting }) {
  const { t } = useI18n();
  const isDone = Boolean(ex.completedAt);
  const [weight, setWeight] = useState(ex.weightUsed ?? '');
  const [difficulty, setDifficulty] = useState(ex.difficulty ?? null);
  // club-equipment-reporting AC16: the optional private note. Seeded from the
  // saved record so a reopened card re-fills, like weight and difficulty.
  // 2026-10-06 UAT: the textarea is NOT shown by default — a small toggle
  // button next to «Marcar completado» reveals it (notes are rare); a card
  // that already carries a saved note opens with the textarea visible.
  const [notes, setNotes] = useState(ex.loggedNotes ?? '');
  const [showNotes, setShowNotes] = useState(() => Boolean(ex.loggedNotes));
  const notesInputId = 'notes-' + ex.exerciseIndex + '-' + (ex.equipmentId ?? 'x');
  // 'loading' | 'filled' | 'empty' — "is the input empty" cannot tell apart
  // "not looked up yet" from "looked up, nothing there" (tech-plan.md D9),
  // and rendering the "Prellenado…" claim before the lookup resolves would
  // be false for one frame.
  const [prefillState, setPrefillState] = useState('loading');
  const weightInputId = 'weight-' + ex.exerciseIndex + '-' + (ex.equipmentId ?? 'x');
  const captionId = weightInputId + '-caption';

  // Prefill: an already-done exercise being reopened shows ITS OWN logged
  // values (correction); a not-yet-done exercise becoming current prefills
  // from the last logged weight for THAT EXERCISE — exercise-level-tracking
  // AC5, since two exercises can share a machine and "last weight for this
  // equipment" was always the wrong question. A rejected lookup degrades to
  // the empty caption and must never block logging (AC19).
  useEffect(() => {
    if (isDone) {
      setWeight(ex.weightUsed ?? '');
      setDifficulty(ex.difficulty ?? null);
      setNotes(ex.loggedNotes ?? '');
      setShowNotes(Boolean(ex.loggedNotes));
      return undefined;
    }
    if (!isExpanded) return undefined;
    const key = exerciseKey(ex);
    if (key == null) {
      setPrefillState('empty');
      return undefined;
    }
    setPrefillState('loading');
    let cancelled = false;
    getLastWeight(key)
      .then((record) => {
        if (cancelled) return;
        if (record) {
          setWeight(record.weight);
          setPrefillState('filled');
        } else {
          setPrefillState('empty');
        }
      })
      .catch(() => {
        if (!cancelled) setPrefillState('empty');
      });
    return () => {
      cancelled = true;
    };
  }, [isExpanded, isDone, ex.equipmentId, ex.name, ex.weightUsed, ex.difficulty, ex.loggedNotes]);

  const isCurrent = isExpanded || (isNextPending && !isDone);

  return (
    <div
      style={{
        background: 'var(--bf-white)',
        border: '1px solid var(--border-default)',
        borderLeft: isCurrent ? '3px solid var(--bf-purple)' : '3px solid transparent',
        borderRadius: 'var(--radius-md)',
        padding: 'var(--space-4)',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        style={{ all: 'unset', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, width: '100%', boxSizing: 'border-box' }}
      >
        <span
          style={{
            width: 24,
            height: 24,
            flexShrink: 0,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: isDone ? 'var(--bf-success)' : 'var(--bf-grey-2)',
            color: isDone ? 'var(--bf-white)' : 'var(--text-muted)',
          }}
        >
          {isDone ? <Icon name="check" size={14} strokeWidth={3} /> : null}
        </span>
        <span style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
          <div dir="auto" style={{ font: '700 15px/1.3 var(--font-sans)', color: 'var(--bf-ink)' }}>{ex.name}</div>
          {isDone && !isExpanded && (
            <div style={{ font: 'var(--text-body-sm)', color: 'var(--text-muted)' }}>
              {ex.weightUsed != null ? ex.weightUsed + ' kg · ' : ''}
              {difficultyLabel(ex.difficulty, t)}
            </div>
          )}
          {!isDone && !isExpanded && (
            <div style={{ font: 'var(--text-body-sm)', color: 'var(--text-muted)' }}>
              {ex.sets} × <span dir="auto">{ex.reps}</span>
            </div>
          )}
        </span>
        {isNextPending && !isDone && !isExpanded && (
          <span style={{ font: '700 11px/1 var(--font-sans)', color: 'var(--bf-purple)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{t('session.currentBadge')}</span>
        )}
      </button>

      {isExpanded && (
        <div style={{ marginTop: 'var(--space-4)', display: 'grid', gap: 'var(--space-4)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 120px), 1fr))', gap: 8 }}>
            <DetailItem
              label={t('session.setsReps')}
              value={
                <>
                  {ex.sets} × <span dir="auto">{ex.reps}</span>
                </>
              }
            />
            <DetailItem label={t('program.rest')} value={t('session.restSecondsAbbrev', { n: ex.restSeconds })} />
            {ex.intensity && <DetailItem label={t('program.intensity')} value={<span dir="auto">{ex.intensity}</span>} />}
          </div>

          <EquipmentRow ex={ex} extraEquipment={extraEquipment} reporting={reporting} />

          <div>
            <label
              htmlFor={weightInputId}
              style={{ display: 'block', font: 'var(--text-label)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}
            >
              {t('session.weightUsedLabel')}
            </label>
            <input
              id={weightInputId}
              type="number"
              inputMode="decimal"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              onFocus={(e) => e.target.select()}
              aria-describedby={captionId}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                font: '700 20px/1.2 var(--font-sans)',
                color: 'var(--bf-ink)',
                border: '1px solid var(--border-control)',
                borderRadius: 'var(--radius-control)',
                padding: '12px 14px',
              }}
            />
            <div id={captionId} style={{ font: 'var(--text-caption)', color: 'var(--text-muted)', marginTop: 4 }}>
              {prefillCaption(prefillState, isDone, t)}
            </div>
          </div>

          <div>
            <div style={{ font: 'var(--text-label)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>{t('session.howWasItLabel')}</div>
            <DifficultyPicker value={difficulty} onChange={setDifficulty} />
          </div>

          {showNotes && (
            <div>
              <label
                htmlFor={notesInputId}
                style={{ display: 'block', font: 'var(--text-label)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}
              >
                {t('session.notesLabel')}
              </label>
              <textarea
                id={notesInputId}
                rows={2}
                dir="auto"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('session.notesPlaceholder')}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  font: '400 15px/1.4 var(--font-sans)',
                  color: 'var(--bf-ink)',
                  border: '1px solid var(--border-control)',
                  borderRadius: 'var(--radius-control)',
                  padding: '10px 14px',
                  resize: 'vertical',
                }}
              />
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button
              variant="primary"
              disabled={!difficulty}
              onClick={() =>
                onComplete({
                  exerciseIndex: ex.exerciseIndex,
                  equipmentId: ex.equipmentId,
                  name: ex.name,
                  weightUsed: weight === '' ? null : Number(weight),
                  difficulty,
                  notes,
                })
              }
              style={{ flex: 1 }}
            >
              <Icon name="check" size={16} /> {t('session.markCompleteAction')}
            </Button>
            {!showNotes && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t('session.addNoteAction')}
                onClick={() => setShowNotes(true)}
                style={{ flexShrink: 0 }}
              >
                <Icon name="pencil" size={14} /> {t('session.addNoteAction')}
              </Button>
            )}
          </div>
          {isDone && (
            <Button variant="ghost" onClick={() => onUndo(ex.exerciseIndex)}>
              {t('common.undo')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
