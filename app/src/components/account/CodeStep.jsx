import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { useI18n } from '../../i18n/index.js';
import { retryAfterSeconds } from '../../lib/backend/errors.js';
import { useWaitLock } from '../../lib/account/useWaitLock.js';
import { formatClock } from '../../lib/account/waitTime.js';
import { OtpField } from './OtpField.jsx';
import { errorText } from './errorText.js';
import { BODY_MUTED, BUSY, ERROR_TEXT, FULL_BUTTON, HEADING } from './styles.js';

/** `invalid_code` answers after which a code is certainly burnt, and the one that earns the warning (D30). */
const BURNT_AFTER = 5;
const WARN_FROM = 3;

/**
 * The code step of sign-in AND restore (one attempts counter server-side, so one
 * component). Everything here is React state: unmounting forgets it (AC43).
 *
 * `onVerify(code)` resolves when done (or handled by the screen) and rejects
 * with the error to show; `onResend()` resolves `{ value: { resendAfter } }`,
 * or null when the screen handled the failure.
 */
export function CodeStep({ heading, sentTo, resendAfter, onVerify, onResend, secondaryLabel, onSecondary, announce }) {
  const { t, locale } = useI18n();
  const id = useId();
  const headingId = `${id}-heading`;
  const messageId = `${id}-message`;
  const otpRef = useRef(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(null); // 'verify' | 'resend' | null
  const [error, setError] = useState(null); // { invalid: true } | { source, text }
  const [wrongCount, setWrongCount] = useState(0);
  const [focusRequest, setFocusRequest] = useState(0);

  const lockElapsed = (source, readyKey) => () => {
    setError((current) => (current?.source === source ? null : current));
    announce(t(readyKey));
  };
  const resendLock = useWaitLock(lockElapsed('resend', 'account.code.resendReady'), resendAfter);
  const verifyLock = useWaitLock(lockElapsed('verify', 'account.code.verifyReady'));

  // Box 1 on arrival, after an error and after a new code.
  useEffect(() => {
    otpRef.current.focus();
  }, [focusRequest]);
  const focusFirstBox = () => setFocusRequest((n) => n + 1);

  const usedUp = wrongCount >= BURNT_AFTER;
  const canVerify = code.length === 6 && !busy && !verifyLock.locked && !usedUp;
  const hasMessage = usedUp || error !== null;

  const verify = async (event) => {
    event.preventDefault();
    if (!canVerify) return;
    setBusy('verify');
    setError(null);
    try {
      await onVerify(code);
    } catch (err) {
      if (err.code === 'invalid_code') {
        setWrongCount(wrongCount + 1);
        setError({ invalid: true });
        if (wrongCount + 1 >= BURNT_AFTER) setCode('');
      } else {
        if (err.code === 'rate_limited') verifyLock.start(retryAfterSeconds(err));
        setError({ source: 'verify', text: errorText(err, t) });
      }
      focusFirstBox();
    } finally {
      setBusy(null);
    }
  };

  const resend = async () => {
    setBusy('resend');
    try {
      const sent = await onResend();
      if (!sent) return;
      setWrongCount(0);
      setCode('');
      if (!verifyLock.locked) setError(null);
      resendLock.start(sent.value.resendAfter);
      announce(t('account.code.resent'));
      focusFirstBox();
    } catch (err) {
      if (err.code === 'rate_limited') resendLock.start(retryAfterSeconds(err));
      setError({ source: 'resend', text: errorText(err, t) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={verify} noValidate>
      <h2 id={headingId} style={HEADING}>{heading}</h2>
      <p style={{ ...BODY_MUTED, overflowWrap: 'anywhere' }}>{sentTo}</p>
      {locale === 'be' && <p style={{ ...BODY_MUTED, marginTop: 0 }}>{t('account.code.beHint')}</p>}
      <div style={{ marginTop: 'var(--space-4)' }}>
        <OtpField
          ref={otpRef}
          value={code}
          onChange={setCode}
          labelledBy={headingId}
          describedBy={hasMessage ? messageId : undefined}
          invalid={Boolean(error?.invalid) && !usedUp}
          readOnly={busy !== null || usedUp}
        />
      </div>
      <div role="alert" id={messageId}>
        {usedUp && <p style={ERROR_TEXT}>{t('account.error.codeUsedUp')}</p>}
        {!usedUp && error?.invalid && <p style={ERROR_TEXT}>{t('account.error.invalidCode')}</p>}
        {!usedUp && error?.invalid && wrongCount >= WARN_FROM && <p style={ERROR_TEXT}>{t('account.error.invalidCodeLimit')}</p>}
        {error?.text && <p style={ERROR_TEXT}>{error.text}</p>}
      </div>
      <Button
        type="submit"
        disabled={!canVerify}
        style={{ ...FULL_BUTTON, marginTop: 12, ...(busy === 'verify' ? BUSY : null) }}
      >
        {t(busy === 'verify' ? 'account.code.verifying' : 'account.code.verify')}
      </Button>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy !== null || resendLock.locked}
          onClick={resend}
          aria-describedby={hasMessage ? messageId : undefined}
          style={{ minHeight: 44, paddingInline: 8 }}
        >
          {resendLock.locked && !resendLock.later
            ? t('account.code.resendIn', { time: formatClock(resendLock.seconds) })
            : t('account.code.resend')}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={onSecondary} style={{ minHeight: 44, paddingInline: 8 }}>
          {secondaryLabel}
        </Button>
      </div>
    </form>
  );
}
