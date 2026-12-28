import React from 'react';
import { Icon } from '../../../design-system/components/primitives/Icon.jsx';
import { GUIDE_HTML, GUIDE_SCHEMA_BYTES } from '../data/guideContent.js';
import { GUIDE_SCHEMA_DOWNLOAD, GUIDE_DATA_FILES_BASE_URL } from '../lib/guideLocale.js';
import { ArticleSheet } from './ArticleSheet.jsx';
import { tFor, useI18n } from '../i18n/index.js';

/** Byte size → de-emphasized "N KB" caption. */
function formatKb(bytes) {
  return Math.round(bytes / 1024) + ' KB';
}

/**
 * "Guía completa" bottom sheet (import-flow-guided-first AC16, D3) — the long
 * LLM-creation guide article plus the schema download row, extracted from the
 * deleted GuideOverlay. Opened from wizard step 2; never a wizard step itself.
 *
 * Keeps GuideOverlay's locale contract (pwa-ui-language AC8): an explicit
 * locale prop wins, else the UI locale from context; the chrome is built
 * with tFor(active) so a bare render (no provider) still works. fr/nl/de
 * fall back to the en article (GUIDE_HTML has es/en/be only).
 *
 * Props:
 *   onClose:      () => void
 *   locale?:      'es' | 'en' | 'be' | ... (defaults to the UI locale)
 *   returnFocusTo?: { current: HTMLElement } — focus target on close
 */
export function GuideSheet({ onClose, locale, returnFocusTo }) {
  const { locale: uiLocale } = useI18n();
  const active = locale ?? uiLocale;
  const t = tFor(active);
  const html = GUIDE_HTML[active] || GUIDE_HTML.en || t('guide.fallbackHtml');

  return (
    <ArticleSheet
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      titleId="guide-sheet-title"
      title={t('promptWizard.fullGuide')}
      closeLabel={t('guide.close')}
      html={html}
    >
      <div
        className="guide-downloads"
        style={{
          marginTop: 'var(--space-4)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          background: 'var(--bf-purple-tint)',
          border: '1px solid var(--bf-purple)',
          borderRadius: 'var(--radius-md)',
          padding: '12px 14px',
        }}
      >
        <div
          className="guide-downloads-heading"
          style={{ display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <Icon name="download" size={18} style={{ color: 'var(--bf-purple)' }} />
          <span style={{ font: '700 13px/1.3 var(--font-sans)', color: 'var(--bf-ink)' }}>
            {t('guide.downloadsHeading')}
          </span>
        </div>
        <p style={{ font: 'var(--text-body-sm)', color: 'var(--bf-ink-2)', margin: 0 }}>
          {t('guide.downloadsBody')}
        </p>
        <div
          className="guide-downloads-grid"
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <a
            href={GUIDE_DATA_FILES_BASE_URL + GUIDE_SCHEMA_DOWNLOAD.path}
            download
            target="_blank"
            rel="noopener noreferrer"
            className="guide-downloads-row"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              background: 'var(--bf-white)',
              border: '1px solid var(--bf-purple)',
              borderRadius: 'var(--radius-control)',
              padding: '8px 12px',
              textDecoration: 'none',
              color: 'var(--bf-ink)',
            }}
          >
            <span className="guide-downloads-row-label" style={{ minWidth: 0 }}>
              <span style={{ font: '600 13px/1.3 var(--font-sans)', color: 'var(--bf-ink)' }}>
                {t('guide.schemaDownloadLabel')}
              </span>
              <br />
              <span
                className="guide-downloads-row-filename"
                style={{ font: '12px/1.4 monospace', color: 'var(--bf-ink-2)' }}
              >
                {GUIDE_SCHEMA_DOWNLOAD.filename}
              </span>
              <span
                className="guide-downloads-row-size"
                style={{ font: 'var(--text-caption)', color: 'var(--text-muted)' }}
              >
                {' '}· {formatKb(GUIDE_SCHEMA_BYTES)}
              </span>
            </span>
            <span
              className="guide-downloads-row-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                font: '600 13px/1 var(--font-sans)',
                color: 'var(--bf-purple)',
                flexShrink: 0,
              }}
            >
              <Icon name="download" size={14} />
              {t('guide.downloadAction')}
            </span>
          </a>
        </div>
      </div>
    </ArticleSheet>
  );
}
