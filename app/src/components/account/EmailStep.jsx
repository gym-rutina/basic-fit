import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { useI18n } from '../../i18n/index.js';
import { errorText } from './errorText.js';
import { BUSY, CAPTION, ERROR_TEXT, FULL_BUTTON, DIVIDER } from './styles.js';

/**
 * Signed out, step one. `notice` is the in-memory reason the last session ended.
 * The unofficial notice is the unofficial-disclaimer feature's key (D27).
 *
 * `onSend(address)` resolves once the screen has moved on, and rejects with the
 * error to show here.
 */
export function EmailStep({ email, onEmailChange, onSend, notice, focusField }) {
  const { t } = useI18n();
  const id = useId();
  const captionId = `${id}-caption`;
  const errorId = `${id}-error`;
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(false);
  const [error, setError] = useState(null);

  // Only after "Change email": the screen never grabs focus when it opens.
  useEffect(() => {
    if (focusField) inputRef.current.focus();
  }, [focusField]);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const address = email.trim();
    setError(null);
    setHint(!address.includes('@'));
    if (!address.includes('@')) return;
    setBusy(true);
    try {
      await onSend(address);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  const invalid = hint || error !== null;

  return (
    <>
      {notice && (
        <p role="status" style={{ display: 'flex', gap: 8, font: 'var(--text-body-sm)', color: 'var(--bf-ink-2)', margin: '0 0 var(--space-4)', overflowWrap: 'anywhere' }}>
          <Icon name="info" size={16} />
          {t(notice === 'purged' ? 'account.notice.purged' : 'account.notice.sessionEnded')}
        </p>
      )}
      <p style={{ background: 'var(--bf-grey-1)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', padding: 16, font: '700 15px/1.4 var(--font-sans)', color: 'var(--bf-ink)', margin: '0 0 var(--space-4)' }}>
        {t('settings.unofficialDisclaimer')}
      </p>
      <form onSubmit={submit} noValidate>
        <label htmlFor={`${id}-email`} style={{ display: 'block', font: 'var(--text-body-sm)', color: 'var(--bf-ink-2)', marginBottom: 6 }}>
          {t('account.email.label')}
        </label>
        <input
          ref={inputRef}
          id={`${id}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck="false"
          dir="ltr"
          value={email}
          readOnly={busy}
          onChange={(e) => onEmailChange(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${errorId} ${captionId}` : captionId}
          style={{ width: '100%', boxSizing: 'border-box', minHeight: 44, padding: 12, font: '16px/1.4 var(--font-sans)', color: 'var(--bf-ink)', background: 'var(--bf-white)', border: `1px solid ${invalid ? 'var(--bf-danger)' : 'var(--border-control)'}`, borderRadius: 'var(--radius-control)' }}
        />
        <div role="alert" id={errorId}>
          {hint && <p style={ERROR_TEXT}>{t('account.email.hintInvalid')}</p>}
          {error && <p style={ERROR_TEXT}>{error}</p>}
        </div>
        <Button type="submit" disabled={busy} style={{ ...FULL_BUTTON, marginTop: 12, ...(busy ? BUSY : null) }}>
          {t(busy ? 'account.email.sending' : 'account.email.send')}
        </Button>
        <p id={captionId} style={CAPTION}>{t('account.email.createsHint')}</p>
      </form>
      <hr aria-hidden="true" style={DIVIDER} />
      <p style={{ ...CAPTION, margin: 0 }}>{t('account.privacy.body')}</p>
    </>
  );
}
