import React, { useRef, useState } from 'react';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { EquipmentReferenceSheet } from '../EquipmentReferenceSheet.jsx';
import { getEquipmentById, mainImageUrl, equipmentDisplayName } from '../../data/equipment.js';
import { buildVideoSearchUrl } from '../../lib/videoQuery.js';
import { useI18n } from '../../i18n/index.js';

/**
 * Compact equipment reference row rendered inside the expanded exercise card.
 * Three display states: unresolved → plain text id; gear → plain text name
 * (AC27, AC29, R4.2/R4.3); resolved catalog machine → button that opens
 * EquipmentReferenceSheet overlay.
 *
 * gym-directory-and-catalog R4.2 — the session resolver merges the catalog
 * with the active rutina's `extraEquipment[]`, session UI only (the Catalog
 * tab's data path is unchanged, AC28). `getEquipmentById` never sees gear —
 * it is scoped to `equipment.json` — so an id that misses the catalog is
 * looked up in `extraEquipment` before falling back to the raw-id text.
 * AC29: `kind: "gear"` carries no images/videos/manuals, so its row is
 * name-only — no image, no model-code, no reference sheet to open.
 *
 * exercise-level-tracking AC18′ (UAT decision A2): the catalog machine video
 * fallback is DELETED here, not demoted — the machine's clip is equipment-
 * level and cannot be the tutorial for whichever exercise is on it today (it
 * stays reachable in the Catálogo tab, unaffected by this feature). Every
 * resolved apparatus now gets a composed exercise-tutorial link via
 * buildVideoQuery, so the sheet always has a video, and the old "resolved +
 * sparse → plain text" branch is unreachable and has been removed (D8).
 *
 * club-equipment-reporting S1 (ux-design.md, revised 2026-10-06 UAT): the
 * «No está» action lives INSIDE the EquipmentReferenceSheet, not on the row —
 * the row shows only the equipment link. It appears in the sheet when a club
 * is selected, the club's exclusions have loaded (never act before knowing)
 * and the machine is not already excluded locally; once tapped it is replaced,
 * for the rest of the visit, by the polite-live-region confirmation (one-tap
 * finality — corrections live in Catálogo → Mi club). Gear and unresolved rows
 * never get it (AC4) — they have no sheet at all.
 *
 * Language comes from useI18n(). `reporting` is the screen's one memoised
 * object `{ clubId, excludedIds, reportedIds, onNotHere, onUndo }` (or null);
 * only the resolved-catalog branch uses it, deriving `canReport`/`reported`
 * for THIS machine before handing the sheet its `{equipmentId, canReport,
 * reported, onNotHere, onUndo}` view.
 */
export function EquipmentRow({ ex, extraEquipment, reporting }) {
  const { t, locale } = useI18n();
  const [sheetOpen, setSheetOpen] = useState(false);
  const triggerRef = useRef(null);

  const eq = getEquipmentById(ex.equipmentId);
  const gear = !eq ? (extraEquipment || []).find((g) => g && g.id === ex.equipmentId) : null;

  if (!eq && !gear) {
    return (
      <div style={{ font: 'var(--text-body-sm)', color: 'var(--text-muted)', padding: '4px 0' }}>
        {ex.equipmentId}
      </div>
    );
  }

  if (gear) {
    return (
      <div dir="auto" style={{ font: 'var(--text-body-sm)', color: 'var(--bf-ink)', padding: '4px 0' }}>
        {equipmentDisplayName(gear, locale)}
      </div>
    );
  }

  const imageUrl = mainImageUrl(eq);
  const seriesPrefix = eq.series ? eq.series + ' ' : '';
  const displayName = seriesPrefix + eq.modelCode + ' — ' + equipmentDisplayName(eq, locale);
  const steps = ex.technique || [];
  const videoHref = buildVideoSearchUrl(ex, eq, locale);
  const videoLabel = t('program.watchTechnique', { name: ex.name });

  const reported = Boolean(reporting && reporting.reportedIds.has(eq.id));
  const excludedLocally = Boolean(reporting && reporting.excludedIds && reporting.excludedIds.has(eq.id));
  const canReport = Boolean(reporting && reporting.clubId && reporting.excludedIds && !excludedLocally);

  return (
    // One grid item (the card lays its children out in a gap grid). The row is
    // just the equipment link; the «No está» action lives inside the sheet.
    <div>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setSheetOpen(true)}
        style={{
          all: 'unset',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '6px 0',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        {imageUrl && (
          <img
            src={imageUrl}
            alt=""
            style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 'var(--radius-control)', flexShrink: 0 }}
          />
        )}
        <span style={{ flex: 1, minWidth: 0, font: 'var(--text-body-sm)', color: 'var(--bf-ink)' }}>
          {displayName}
        </span>
        <Icon name="chevron-right" size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      </button>

      {sheetOpen && (
        <EquipmentReferenceSheet
          name={displayName}
          imageUrl={imageUrl}
          steps={steps}
          videoHref={videoHref}
          videoLabel={videoLabel}
          reporting={{ equipmentId: eq.id, canReport, reported, onNotHere: reporting?.onNotHere, onUndo: reporting?.onUndo }}
          onClose={() => {
            setSheetOpen(false);
            triggerRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
