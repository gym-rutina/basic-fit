import React, { useRef } from 'react';
import { Icon } from '../../../design-system/components/primitives/Icon.jsx';
import { SheetShell } from './sheet/SheetShell.jsx';

/* Scoped styles for guide article content (pre-rendered HTML from Markdown). */
const ARTICLE_CSS = `
  .guide-article h1 { font: var(--text-h2); color: var(--bf-ink); margin: 0 0 16px; }
  .guide-article h2 { font: var(--text-h3); color: var(--bf-ink); margin: 24px 0 12px; }
  .guide-article h3 { font: var(--text-h4); color: var(--bf-ink); margin: 20px 0 8px; }
  .guide-article p  { margin: 8px 0; }
  .guide-article ul, .guide-article ol { padding-left: 20px; display: grid; gap: 6px; margin: 8px 0; }
  .guide-article li { margin: 0; }
  .guide-article strong { font-weight: 700; }
  .guide-article a { color: var(--text-link); }
  .guide-article blockquote {
    margin: 12px 0;
    padding: 10px 14px;
    border-left: 3px solid var(--bf-purple);
    background: var(--bf-grey-1);
    color: var(--bf-ink-2);
  }
  .guide-article table {
    width: 100%;
    border-collapse: collapse;
    font: 13px/1.4 var(--font-sans);
    margin: 12px 0;
    display: block;
    overflow-x: auto;
  }
  .guide-article th, .guide-article td {
    border: 1px solid var(--border-control);
    padding: 6px 10px;
    text-align: left;
    vertical-align: top;
  }
  .guide-article th { background: var(--bf-grey-1); font-weight: 700; }
  .guide-article code {
    font: 13px/1.4 monospace;
    background: var(--bf-grey-1);
    padding: 1px 5px;
    border-radius: 3px;
  }
  .guide-article pre {
    background: var(--bf-grey-1);
    border-radius: var(--radius-control);
    padding: 12px 14px;
    font: 13px/1.5 monospace;
    overflow-x: auto;
    white-space: pre-wrap;
    margin: 8px 0;
  }
  .guide-article pre code {
    background: none;
    padding: 0;
  }
`;

/**
 * Bottom sheet showing a bundled, pre-rendered Markdown article under a title
 * and a close button. `children` render below the article; `lang` marks the
 * title and article when their language differs from the UI's.
 */
export function ArticleSheet({ onClose, returnFocusTo, titleId, title, closeLabel, html, lang, children }) {
  const closeRef = useRef(null);

  return (
    <>
      <style>{ARTICLE_CSS}</style>
      <SheetShell
        onClose={onClose}
        labelledBy={titleId}
        initialFocusRef={closeRef}
        returnFocusTo={returnFocusTo}
        maxHeight="88vh"
        trapFocus
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 'var(--space-4)' }}>
          <h2 id={titleId} lang={lang} style={{ font: 'var(--text-h4)', color: 'var(--bf-ink)', margin: 0 }}>
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            style={{
              width: 44,
              height: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              background: 'none',
              border: 'none',
              borderRadius: 'var(--radius-control)',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Icon name="x" size={20} />
          </button>
        </div>

        <article
          className="guide-article"
          lang={lang}
          style={{ font: 'var(--text-body-sm)', color: 'var(--bf-ink)', lineHeight: 1.6 }}
          dangerouslySetInnerHTML={{ __html: html }}
        />

        {children}
      </SheetShell>
    </>
  );
}
