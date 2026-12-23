import React, { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { ConfirmSheet } from '../ConfirmSheet.jsx';
import { useI18n } from '../../i18n/index.js';
import { errorText } from './errorText.js';
import { SuccessLine } from './SuccessLine.jsx';
import { BUSY, CAPTION, ERROR_TEXT } from './styles.js';

/**
 * The account's `syncEnabled` flag (D24, D28). The Sync row and the Devices
 * note's "Turn on sync" share this one handler and busy state (AC23).
 *
 * The seam does not patch the flag into the stored session, so every change is
 * followed by `refreshAccount()`; if that fails, the value the server just
 * returned stands in (`setSyncOverride`).
 */
export function useSyncToggle({ client, seam, refreshAccount, setSyncOverride, announce }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { kind: 'on'|'off'|'plus'|'unavailable'|'error', text? }
  const inFlight = useRef(false);

  const apply = async (enabled) => {
    const sent = await seam(() => client.setSyncEnabled(enabled));
    if (!sent) return false;
    if (!(await refreshAccount())) setSyncOverride(sent.value.enabled);
    const kind = enabled ? 'on' : 'off';
    setResult({ kind });
    announce(t(`sync.status.${kind}`));
    return true;
  };

  /** @returns {Promise<'on'|'failed'|'handled'>} */
  const turnOn = async () => {
    if (inFlight.current) return 'handled';
    inFlight.current = true;
    setBusy(true);
    setResult(null);
    try {
      return (await apply(true)) ? 'on' : 'handled';
    } catch (err) {
      if (err.code === 'plus_required') setResult({ kind: 'plus' });
      else if (err.code === 'not_implemented') setResult({ kind: 'unavailable' });
      else setResult({ kind: 'error', text: errorText(err, t) });
      return 'failed';
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return { busy, result, turnOn, turnOff: () => apply(false), clearResult: () => setResult(null) };
}

/** The Sync row and its turn-off confirm. The ref is the focusable group. */
export const SyncSection = forwardRef(function SyncSection({ enabled, sync }, ref) {
  const { t } = useI18n();
  const id = useId();
  const titleId = `${id}-title`;
  const captionId = `${id}-caption`;
  const actionRef = useRef(null);
  const [sheet, setSheet] = useState(null); // { busy, error } while the confirm is open
  const [refocus, setRefocus] = useState(false);
  const { busy, result } = sync;

  // A busy button loses focus; put it back on the row's own control.
  useEffect(() => {
    if (!refocus || busy) return;
    actionRef.current.querySelector('button').focus();
    setRefocus(false);
  }, [refocus, busy]);

  const toggle = async () => {
    if (enabled) {
      sync.clearResult();
      setSheet({ busy: false, error: null });
    } else if ((await sync.turnOn()) === 'on') {
      setRefocus(true);
    }
  };

  const confirmOff = async () => {
    setSheet({ busy: true, error: null });
    try {
      await sync.turnOff();
      setSheet(null);
    } catch (err) {
      setSheet({ busy: false, error: t(err.code === 'backend_unavailable' ? 'account.error.offline' : 'sync.off.error') });
    }
  };

  const note = result?.kind === 'plus' ? t('sync.note.plus') : result?.kind === 'unavailable' ? t('sync.note.unavailable') : null;

  return (
    <>
      <div ref={ref} role="group" aria-labelledby={titleId} aria-busy={busy || undefined} tabIndex={-1}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <span id={titleId} style={{ flex: '1 1 10rem', minWidth: 0, font: '600 15px/1.4 var(--font-sans)', color: 'var(--bf-ink)' }}>
            {t('sync.title')}
            <span style={{ fontWeight: 400, color: 'var(--bf-ink-2)' }}>
              {' · '}
              {t(enabled ? 'sync.state.on' : 'sync.state.off')}
            </span>
          </span>
          <span ref={actionRef}>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={toggle}
              aria-describedby={captionId}
              style={{ minHeight: 44, whiteSpace: 'nowrap', ...(busy ? BUSY : null) }}
            >
              {t(busy ? 'sync.turningOn' : enabled ? 'sync.turnOff' : 'sync.turnOn')}
            </Button>
          </span>
        </div>
        <div role="status">
          {note && (
            <p id={captionId} style={{ ...CAPTION, display: 'flex', gap: 6, color: 'var(--bf-ink-2)' }}>
              <Icon name="info" size={14} />
              {note}
            </p>
          )}
        </div>
        {!note && <p id={captionId} style={CAPTION}>{t(enabled ? 'sync.caption.on' : 'sync.caption.off')}</p>}
        <div role="alert">{result?.kind === 'error' && <p style={ERROR_TEXT}>{result.text}</p>}</div>
        {(result?.kind === 'on' || result?.kind === 'off') && <SuccessLine>{t(`sync.status.${result.kind}`)}</SuccessLine>}
      </div>
      {sheet && (
        <ConfirmSheet
          danger
          title={t('sync.off.title')}
          description={t('sync.off.body')}
          primaryLabel={t(sheet.busy ? 'sync.off.busy' : 'sync.off.confirm')}
          onPrimary={confirmOff}
          onCancel={() => setSheet(null)}
          busy={sheet.busy}
          error={sheet.error}
        />
      )}
    </>
  );
});
