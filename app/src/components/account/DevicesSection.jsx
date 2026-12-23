import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { ConfirmSheet } from '../ConfirmSheet.jsx';
import { useI18n } from '../../i18n/index.js';
import { AddWatchSheet } from './AddWatchSheet.jsx';
import { DeviceRow, deviceName } from './DeviceRow.jsx';
import { BODY_MUTED, BUSY, DIVIDER, ERROR_TEXT } from './styles.js';

/** A backend that cannot do devices: the section does not exist (AC21). */
const ABSENT_CODES = new Set(['not_implemented', 'unknown_tenant', 'contract_version_unsupported']);
const SKELETON = { height: 56, background: 'var(--bf-grey-1)', borderRadius: 'var(--radius-md)', marginTop: 8 };

/**
 * Linked watches: list, Add watch and Unlink. The list is loaded once per mount;
 * a claim or revoke edits it locally. Listing and unlinking need neither Plus
 * nor sync.
 */
export function DevicesSection({ client, seam, refreshAccount, syncEnabled, syncBusy, onTurnOnSync, setSyncOverride, announce }) {
  const { t } = useI18n();
  const headingId = useId();
  const headingRef = useRef(null);
  const addRef = useRef(null);
  const listRef = useRef(null);
  const started = useRef(false);
  const [list, setList] = useState({ status: 'loading', devices: [] });
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState(null); // 'plus_required' | 'not_implemented' from a claim
  const [unlink, setUnlink] = useState(null); // { device, busy, error } while the confirm is open
  const [focusTarget, setFocusTarget] = useState(null); // 'add' | row index

  const load = async () => {
    setList({ status: 'loading', devices: [] });
    try {
      const listed = await seam(() => client.listDevices());
      if (listed) setList({ status: 'loaded', devices: listed.value });
    } catch (err) {
      if (ABSENT_CODES.has(err.code)) setList({ status: 'absent', devices: [] });
      else setList({ status: 'error', devices: [], errorKey: err.code === 'backend_unavailable' ? 'devices.loadOffline' : 'devices.loadError' });
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load();
  }, []);

  // Sync coming on answers whatever the last claim complained about.
  useEffect(() => {
    if (syncEnabled) setNote(null);
  }, [syncEnabled]);

  // Focus moves once the control it goes to is on screen.
  useEffect(() => {
    if (focusTarget === null) return;
    const rows = listRef.current?.querySelectorAll('.account-unlink');
    const row = focusTarget !== 'add' && rows?.length ? rows[Math.min(focusTarget, rows.length - 1)] : null;
    (row ?? addRef.current?.querySelector('button') ?? headingRef.current)?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  if (list.status === 'absent') return null;

  const loaded = list.status === 'loaded';

  const turnOnFromNote = async () => {
    if ((await onTurnOnSync()) === 'on') setFocusTarget('add');
  };

  const linked = (device) => {
    setList((current) => ({ ...current, devices: [...current.devices, device] }));
    setAdding(false);
    announce(t('devices.claim.success', { name: deviceName(device) }));
  };

  const refused = async (code) => {
    setAdding(false);
    if (code !== 'sync_not_enabled') setNote(code);
    if (code === 'not_implemented') return;
    const refreshed = await refreshAccount();
    if (!refreshed && code === 'sync_not_enabled') setSyncOverride(false);
  };

  const confirmUnlink = async () => {
    const { device } = unlink;
    setUnlink({ device, busy: true, error: null });
    try {
      const revoked = await seam(() => client.revokeDevice(device.deviceId));
      setUnlink(null);
      if (!revoked) return;
      const index = list.devices.findIndex((d) => d.deviceId === device.deviceId);
      setList((current) => ({ ...current, devices: current.devices.filter((d) => d.deviceId !== device.deviceId) }));
      setFocusTarget(index);
      announce(t('devices.unlinked'));
    } catch (err) {
      setUnlink({ device, busy: false, error: t(err.code === 'backend_unavailable' ? 'account.error.offline' : 'devices.unlink.error') });
    }
  };

  return (
    <>
      <hr aria-hidden="true" style={DIVIDER} />
      <section aria-labelledby={headingId}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }}>
          <h2 ref={headingRef} id={headingId} tabIndex={-1} style={{ font: 'var(--text-label)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-muted)', margin: 0 }}>
            {t('devices.title')}
          </h2>
          {loaded && syncEnabled && (
            <span ref={addRef}>
              <Button
                variant="outline"
                size="sm"
                aria-label={t('devices.add.title')}
                onClick={() => {
                  setNote(null);
                  setAdding(true);
                }}
                style={{ minHeight: 44 }}
              >
                <Icon name="plus" size={14} />
                {t('devices.add')}
              </Button>
            </span>
          )}
        </div>

        <div role="status">{note === 'not_implemented' && <p style={BODY_MUTED}>{t('devices.note.notAvailable')}</p>}</div>

        {list.status === 'loading' && (
          <div aria-busy="true">
            <span role="status" className="sr-only">{t('devices.loading')}</span>
            <div style={SKELETON} />
            <div style={SKELETON} />
          </div>
        )}

        {list.status === 'error' && (
          <>
            <p role="alert" style={ERROR_TEXT}>{t(list.errorKey)}</p>
            <Button variant="ghost" size="sm" onClick={load} style={{ minHeight: 44, paddingInline: 8 }}>
              {t('common.retry')}
            </Button>
          </>
        )}

        {loaded && list.devices.length === 0 && <p style={BODY_MUTED}>{t('devices.empty')}</p>}
        {loaded && list.devices.length > 0 && (
          <ul ref={listRef} aria-label={t('devices.listLabel')} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {list.devices.map((device, i) => (
              <DeviceRow
                key={device.deviceId}
                device={device}
                divided={i > 0}
                onUnlink={() => setUnlink({ device, busy: false, error: null })}
              />
            ))}
          </ul>
        )}

        {loaded && note === 'plus_required' && <p style={BODY_MUTED}>{t('devices.note.needsPlus')}</p>}
        {loaded && note !== 'plus_required' && !syncEnabled && (
          <>
            <p style={BODY_MUTED}>{t('devices.note.needsSync')}</p>
            <Button variant="ghost" size="sm" disabled={syncBusy} onClick={turnOnFromNote} style={{ minHeight: 44, paddingInline: 8, ...(syncBusy ? BUSY : null) }}>
              {t(syncBusy ? 'sync.turningOn' : 'devices.note.turnOnSync')}
            </Button>
          </>
        )}
      </section>

      {adding && (
        <AddWatchSheet
          onClaim={(code) => seam(() => client.claimDevice(code))}
          onLinked={linked}
          onRefused={refused}
          onClose={() => setAdding(false)}
        />
      )}
      {unlink && (
        <ConfirmSheet
          danger
          title={t('devices.unlink.title', { name: deviceName(unlink.device) })}
          description={t('devices.unlink.body', { name: deviceName(unlink.device) })}
          primaryLabel={t(unlink.busy ? 'devices.unlink.busy' : 'devices.unlink.confirm')}
          onPrimary={confirmUnlink}
          onCancel={() => setUnlink(null)}
          busy={unlink.busy}
          error={unlink.error}
        />
      )}
    </>
  );
}
