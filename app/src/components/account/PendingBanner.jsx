import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { useI18n } from '../../i18n/index.js';
import { retryAfterSeconds } from '../../lib/backend/errors.js';
import { useWaitLock } from '../../lib/account/useWaitLock.js';
import { classifyWait, formatClock } from '../../lib/account/waitTime.js';
import { CodeStep } from './CodeStep.jsx';
import { errorText } from './errorText.js';
import { BODY_MUTED, BUSY, CAPTION, ERROR_TEXT, FULL_BUTTON, HEADING } from './styles.js';

/**
 * Pending deletion: the banner, and the restore code step that replaces it.
 * `date` is null while only the post-delete flag says so. `onRequestCode()` and
 * `onRestore(code)` follow CodeStep's `onResend` / `onVerify` contracts.
 */
export function PendingBanner({ date, email, focusHeading, onRequestCode, onRestore, announce }) {
  const { t, locale } = useI18n();
  const headingRef = useRef(null);
  const actionRef = useRef(null);
  const [codeSent, setCodeSent] = useState(null); // { resendAfter } while on the code step
  const [cancelled, setCancelled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const cooldown = useWaitLock(() => announce(t('account.code.resendReady')));

  // Arriving from the delete sheet, the control that had focus is gone.
  useEffect(() => {
    if (focusHeading) headingRef.current.focus();
  }, []);
  useEffect(() => {
    if (cancelled && !codeSent) actionRef.current.querySelector('button').focus();
  }, [cancelled, codeSent]);

  const request = async () => {
    setBusy(true);
    setError(null);
    try {
      const sent = await onRequestCode();
      if (sent) setCodeSent(sent.value);
    } catch (err) {
      const wait = err.code === 'rate_limited' ? retryAfterSeconds(err) : null;
      if (classifyWait(wait).kind === 'unknown') setError(errorText(err, t));
      else cooldown.start(wait);
    } finally {
      setBusy(false);
    }
  };

  if (codeSent) {
    return (
      <div style={{ marginTop: 'var(--space-6)' }}>
        <CodeStep
          heading={t('account.restore.heading')}
          sentTo={t('account.restore.sentTo', { email })}
          resendAfter={codeSent.resendAfter}
          onVerify={onRestore}
          onResend={onRequestCode}
          secondaryLabel={t('common.cancel')}
          onSecondary={() => {
            setCancelled(true);
            setCodeSent(null);
          }}
          announce={announce}
        />
      </div>
    );
  }

  return (
    <section style={{ marginTop: 'var(--space-6)', background: 'var(--bf-danger-tint)', border: '1px solid var(--bf-danger)', borderRadius: 'var(--radius-md)', padding: 16, overflowWrap: 'anywhere' }}>
      <h2 ref={headingRef} tabIndex={-1} style={{ ...HEADING, display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="alert-triangle" size={18} />
        {t('account.pending.title')}
      </h2>
      <p style={{ ...BODY_MUTED, color: 'var(--bf-ink)' }}>
        {date
          ? t('account.pending.bodyDate', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(date)) })
          : t('account.pending.bodyFallback')}
      </p>
      <div ref={actionRef} style={{ marginTop: 12 }}>
        <Button disabled={busy || cooldown.locked} onClick={request} style={{ ...FULL_BUTTON, ...(busy ? BUSY : null) }}>
          {t(busy ? 'account.pending.requesting' : 'account.pending.restore')}
        </Button>
      </div>
      {cooldown.locked && (
        <p style={{ ...CAPTION, color: 'var(--bf-ink)' }}>
          {cooldown.later ? t('account.code.later') : t('account.pending.cooldown', { time: formatClock(cooldown.seconds) })}
        </p>
      )}
      <div role="alert">{error && <p style={ERROR_TEXT}>{error}</p>}</div>
    </section>
  );
}
