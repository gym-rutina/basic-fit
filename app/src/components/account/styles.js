/** Shared inline styles of the account and devices surfaces (design-system tokens only). */

export const CAPTION = { font: 'var(--text-caption)', color: 'var(--text-muted)', margin: '8px 0 0' };
export const BODY_MUTED = { font: 'var(--text-body-sm)', color: 'var(--text-muted)', margin: '8px 0 0' };
export const ERROR_TEXT = { font: 'var(--text-body-sm)', color: 'var(--bf-danger)', margin: '8px 0 0' };
export const HEADING = { font: '700 16px/1.3 var(--font-sans)', color: 'var(--bf-ink)', margin: 0 };
export const DIVIDER = { border: 'none', borderTop: '1px solid var(--border-default)', margin: 'var(--space-6) 0' };
export const FULL_BUTTON = { width: '100%', minHeight: 44 };
/**
 * A busy button stays `disabled`, but keeps receiving the pointer so a second
 * tap is swallowed by it rather than by whatever sits underneath.
 */
export const BUSY = { pointerEvents: 'auto' };
