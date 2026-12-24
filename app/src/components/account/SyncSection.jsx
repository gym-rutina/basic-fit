import React, { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { ConfirmSheet } from '../ConfirmSheet.jsx';
import { useI18n } from '../../i18n/index.js';
import { useSync } from '../../lib/sync/SyncProvider.jsx';
import { errorText } from './errorText.js';
import { CombineSheet, ConsentSheet } from './SyncSheets.jsx';
import { SuccessLine } from './SuccessLine.jsx';
import { BODY_MUTED, BUSY, CAPTION, ERROR_TEXT, FULL_BUTTON } from './styles.js';

const DANGER_BLOCK = { display: 'flex', gap: 8, background: 'var(--bf-danger-tint)', border: '1px solid var(--bf-danger)', borderRadius: 'var(--radius-md)', padding: '10px 14px', font: 'var(--text-body-sm)', color: 'var(--bf-danger)', margin: '8px 0 0' };

/**
 * Turning sync on and off. The Sync row and the Devices note's "Turn on sync"
 * share this one handler and busy state (AC23). Turning on asks for consent
 * (S10), then enables, then runs the first sync, which may ask to combine (S11).
 *
 * The seam does not patch the `syncEnabled` flag into the stored session, so
 * every change is followed by `refreshAccount()`; if that fails, the value the
 * server just returned stands in (`setSyncOverride`).
 */
export function useSyncToggle({ client, seam, refreshAccount, setSyncOverride, announce }) {
  const { t } = useI18n();
  const { engine, state } = useSync();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { kind: 'on'|'off'|'combined'|'plus'|'unavailable' }
  const [sheet, setSheet] = useState(null); // { step: 'consent'|'combine', busy, error, info }
  const [outcome, setOutcome] = useState(null);
  const waiting = useRef(null);
  const inFlight = useRef(false);

  // Resolved after the sheet has unmounted, so it cannot take the focus back.
  useEffect(() => {
    if (!outcome) return;
    waiting.current?.(outcome);
    waiting.current = null;
    setOutcome(null);
  }, [outcome]);

  const close = (value) => {
    setSheet(null);
    setBusy(false);
    setOutcome(value);
  };

  const report = (kind) => {
    setResult({ kind });
    announce(t(`sync.status.${kind}`));
  };

  const switched = async (enabled) => {
    if (!(await refreshAccount())) setSyncOverride(enabled);
  };

  const finishSetup = (status, kind) => {
    if (status === 'synced') report(kind);
    close(status === 'synced' || engine.getState().setUp ? 'on' : 'failed');
  };

  /** @returns {Promise<'on'|'failed'|'handled'>} */
  const turnOn = () => {
    if (waiting.current) return Promise.resolve('handled');
    setResult(null);
    setSheet({ step: 'consent' });
    return new Promise((resolve) => {
      waiting.current = resolve;
    });
  };

  const agree = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setSheet({ step: 'consent', busy: true });
    try {
      const sent = await seam(() => client.setSyncEnabled(true));
      if (!sent) return close('handled');
      await switched(sent.value.enabled);
      if (!engine) {
        report('on');
        return close('on');
      }
      const setup = await engine.beginSetup();
      if (setup.status !== 'confirm') return finishSetup(setup.status, 'on');
      setBusy(false);
      setSheet({ step: 'combine', info: setup });
    } catch (err) {
      if (err.code === 'plus_required' || err.code === 'not_implemented') {
        setResult({ kind: err.code === 'plus_required' ? 'plus' : 'unavailable' });
        return close('failed');
      }
      setBusy(false);
      setSheet({ step: 'consent', error: errorText(err, t) });
    } finally {
      inFlight.current = false;
    }
  };

  const combine = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const { info } = sheet;
    setBusy(true);
    setSheet({ step: 'combine', info, busy: true });
    try {
      const { status } = await engine.confirmSetup();
      if (status === 'synced' || status === 'update-needed' || status === 'session-ended' || engine.getState().setUp) {
        return finishSetup(status, 'combined');
      }
      setBusy(false);
      setSheet({ step: 'combine', info, error: t(status === 'offline' ? 'account.error.offline' : 'sync.combine.error') });
    } finally {
      inFlight.current = false;
    }
  };

  /** A failed delete rejects. @returns {Promise<'done'|'download-failed'>} */
  const turnOff = async ({ anyway = false } = {}) => {
    const sent = await seam(() => (engine ? engine.turnOff({ anyway }) : client.setSyncEnabled(false)));
    if (!sent) return 'done';
    if (sent.value.status === 'download-failed') return 'download-failed';
    if (sent.value.status === 'session-ended') return 'done';
    await switched(false);
    report('off');
    return 'done';
  };

  return {
    busy,
    result,
    sheet,
    engine,
    state,
    turnOn,
    agree,
    combine,
    cancel: () => close('handled'),
    turnOff,
    clearResult: () => setResult(null),
  };
}

/** The Sync row and its sheets. The ref is the focusable group. */
export const SyncSection = forwardRef(function SyncSection({ enabled, sync, announce }, ref) {
  const { t, locale } = useI18n();
  const id = useId();
  const titleId = `${id}-title`;
  const captionId = `${id}-caption`;
  const actionRef = useRef(null);
  const nowRef = useRef(null);
  const [off, setOff] = useState(null); // { step: 'confirm'|'anyway', busy, error } while turning off
  const [refocus, setRefocus] = useState(null); // ref of the control to focus once idle
  const [userCause, setUserCause] = useState(null); // the failure of the last "Sync now"
  const [asking, setAsking] = useState(null); // { before: cause } while a "Sync now" is pending
  const { busy, result, engine, state } = sync;

  const notice = state?.notice;
  const on = enabled && notice !== 'plus' && notice !== 'off-elsewhere';
  const running = Boolean(state?.running);
  const working = busy || running;
  const setUp = Boolean(state?.setUp);
  const time = (iso) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

  // A busy button loses focus; put it back.
  useEffect(() => {
    if (!refocus || working) return;
    refocus.current?.querySelector('button')?.focus();
    setRefocus(null);
  }, [refocus, working]);

  const turnOn = async () => {
    if ((await sync.turnOn()) !== 'handled') setRefocus(actionRef);
  };

  const toggle = () => {
    if (!on) return turnOn();
    sync.clearResult();
    setOff({ step: 'confirm' });
  };

  const syncNow = async () => {
    sync.clearResult();
    setRefocus(nowRef);
    setAsking({ before: engine.getState().cause });
    const { status } = await engine.syncNow();
    const { cause, lastSyncedAt } = engine.getState();
    setUserCause(cause);
    setAsking(null);
    if (status === 'synced') announce(t('sync.lastSynced', { time: time(lastSyncedAt) }));
  };

  const confirmOff = async (anyway) => {
    const step = off.step;
    setOff({ step, busy: anyway ? 'anyway' : 'retry' });
    try {
      if ((await sync.turnOff({ anyway })) === 'download-failed') setOff({ step: 'anyway' });
      else setOff(null);
    } catch (err) {
      setOff({ step, error: t(err.code === 'backend_unavailable' ? 'account.error.offline' : 'sync.off.error') });
    }
  };

  const plus = result?.kind === 'plus' || notice === 'plus';
  const note = plus
    ? t('sync.note.plus')
    : result?.kind === 'unavailable'
      ? t('sync.note.unavailable')
      : notice === 'off-elsewhere'
        ? t('sync.note.offElsewhere')
        : null;
  const caption = !on ? 'sync.caption.off' : engine && !setUp ? 'sync.notSetUp' : 'sync.caption.on';

  const error = on ? state?.error : null;
  let problem = null;
  if (error === 'full' || error === 'update') {
    problem = (
      <p style={DANGER_BLOCK}>
        <Icon name="alert-triangle" size={16} style={{ flexShrink: 0 }} />
        {t(`sync.error.${error}`)}
      </p>
    );
  } else if (error) {
    const text = error === 'rate_limited' ? errorText(state.cause ?? { code: 'rate_limited' }, t) : t(`sync.error.${error}`);
    problem = <p style={ERROR_TEXT}>{text}</p>;
  }
  // In the alert from the first render, so the line is never moved after it appears.
  const fromUser = Boolean(state?.cause && (asking ? state.cause !== asking.before : state.cause === userCause));

  return (
    <>
      <div ref={ref} role="group" aria-labelledby={titleId} aria-busy={working || undefined} tabIndex={-1}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <span id={titleId} style={{ flex: '1 1 10rem', minWidth: 0, font: '600 15px/1.4 var(--font-sans)', color: 'var(--bf-ink)' }}>
            {t('sync.title')}
            <span style={{ fontWeight: 400, color: 'var(--bf-ink-2)' }}>
              {' · '}
              {t(on ? 'sync.state.on' : 'sync.state.off')}
            </span>
          </span>
          <span ref={actionRef}>
            <Button
              variant="outline"
              size="sm"
              disabled={working}
              onClick={toggle}
              aria-describedby={captionId}
              style={{ minHeight: 44, whiteSpace: 'nowrap', ...(working ? BUSY : null) }}
            >
              {t(busy ? 'sync.turningOn' : on ? 'sync.turnOff' : 'sync.turnOn')}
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
        {!note && <p id={captionId} style={CAPTION}>{t(caption)}</p>}
        {engine && on && !setUp && (
          <div style={{ marginTop: 12 }}>
            <Button variant="outline" disabled={working} onClick={turnOn} style={{ ...FULL_BUTTON, ...(working ? BUSY : null) }}>
              {t(busy ? 'sync.turningOn' : 'sync.setUp')}
            </Button>
          </div>
        )}
        {fromUser ? null : problem}
        <div role="alert">{fromUser && problem}</div>
        {engine && on && setUp && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            <p style={{ ...BODY_MUTED, margin: 0 }}>
              {running ? t('sync.running') : state.lastSyncedAt && t('sync.lastSynced', { time: time(state.lastSyncedAt) })}
            </p>
            <span ref={nowRef} style={{ marginLeft: 'auto' }}>
              <Button variant="ghost" size="sm" disabled={working} onClick={syncNow} style={{ minHeight: 44, paddingInline: 8, ...(working ? BUSY : null) }}>
                {t('sync.now')}
              </Button>
            </span>
          </div>
        )}
        {(result?.kind === 'on' || result?.kind === 'off' || result?.kind === 'combined') && (
          <SuccessLine>{t(`sync.status.${result.kind}`)}</SuccessLine>
        )}
      </div>
      {sync.sheet?.step === 'consent' && <ConsentSheet sheet={sync.sheet} onAgree={sync.agree} onCancel={sync.cancel} />}
      {sync.sheet?.step === 'combine' && <CombineSheet sheet={sync.sheet} onCombine={sync.combine} onCancel={sync.cancel} />}
      {off?.step === 'confirm' && (
        <ConfirmSheet
          key="off"
          danger
          title={t('sync.off.title')}
          description={t('sync.off.body')}
          primaryLabel={t(off.busy ? 'sync.off.busy' : 'sync.off.confirm')}
          onPrimary={() => confirmOff(false)}
          onCancel={() => setOff(null)}
          busy={Boolean(off.busy)}
          error={off.error}
        />
      )}
      {off?.step === 'anyway' && (
        <ConfirmSheet
          key="anyway"
          danger
          title={t('sync.offAnyway.title')}
          description={t('sync.offAnyway.body')}
          primaryLabel={t(off.busy === 'anyway' ? 'sync.off.busy' : 'sync.offAnyway.confirm')}
          onPrimary={() => confirmOff(true)}
          secondaryLabel={t(off.busy === 'retry' ? 'sync.off.busy' : 'common.retry')}
          onSecondary={() => confirmOff(false)}
          onCancel={() => setOff(null)}
          busy={Boolean(off.busy)}
          error={off.error}
        />
      )}
    </>
  );
});
