import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { SheetShell } from '../sheet/SheetShell.jsx';
import { useI18n } from '../../i18n/index.js';
import { OtpField } from './OtpField.jsx';
import { errorText } from './errorText.js';
import { BODY_MUTED, ERROR_TEXT, FULL_BUTTON } from './styles.js';

/** Claim answers that are about the account or the server, not about the typed code. */
const REFUSALS = new Set(['plus_required', 'sync_not_enabled', 'not_implemented']);

/**
 * The Add watch dialog (D23). The typed digits live only as long as it does.
 * `onClaim(code)` resolves `{ value: Device }`, or null when the screen handled
 * the failure; `onRefused(code)` closes over a refusal that is not the code's fault.
 */
export function AddWatchSheet({ onClaim, onLinked, onRefused, onClose }) {
  const { t } = useI18n();
  const id = useId();
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;
  const errorId = `${id}-error`;
  const otpRef = useRef(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null); // { invalid, text }
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    if (error) otpRef.current.focus();
  }, [error]);

  const submit = async (event) => {
    event.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const claimed = await onClaim(code);
      if (claimed) onLinked(claimed.value);
      else onClose();
    } catch (err) {
      if (REFUSALS.has(err.code)) {
        onRefused(err.code);
        return;
      }
      const invalid = err.code === 'invalid_pairing_code';
      setError({ invalid, text: invalid ? t('devices.claim.invalidPairing') : errorText(err, t) });
      setBusy(false);
    }
  };

  /** Back and Escape: ignored while linking. */
  const dismiss = () => {
    if (busyRef.current) return false;
    onClose();
    return true;
  };

  return (
    <SheetShell labelledBy={titleId} scrimCloses={false} trapFocus initialFocusRef={otpRef} onBack={dismiss} onEscape={dismiss}>
      <form onSubmit={submit} noValidate>
        <h3 id={titleId} style={{ font: 'var(--text-h3)', color: 'var(--bf-ink)', margin: 0 }}>{t('devices.add.title')}</h3>
        <p id={bodyId} style={{ ...BODY_MUTED, marginBottom: 'var(--space-4)' }}>{t('devices.add.body')}</p>
        <OtpField
          ref={otpRef}
          value={code}
          onChange={setCode}
          labelledBy={titleId}
          describedBy={error ? `${bodyId} ${errorId}` : bodyId}
          invalid={Boolean(error?.invalid)}
          readOnly={busy}
        />
        <div role="alert" id={errorId}>{error && <p style={ERROR_TEXT}>{error.text}</p>}</div>
        <div style={{ display: 'grid', gap: 10, marginTop: 'var(--space-4)' }}>
          <Button type="submit" disabled={busy || code.length !== 6} style={FULL_BUTTON}>
            {t(busy ? 'devices.claim.busy' : 'devices.claim.action')}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose} style={FULL_BUTTON}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </SheetShell>
  );
}
