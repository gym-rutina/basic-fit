import React from 'react';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { useI18n } from '../../i18n/index.js';

const ONE_LINE = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

export const deviceName = (device) => device.deviceName ?? device.model;

/** Two lines: name, then last sync (and the model when the name is not it). The linked date is not shown (D23). */
export function DeviceRow({ device, onUnlink, divided }) {
  const { t, locale } = useI18n();
  const name = deviceName(device);
  const synced = device.lastSeenAt
    ? t('devices.synced', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(device.lastSeenAt)) })
    : t('devices.neverSynced');
  const detail = name === device.model ? synced : `${synced} · ${device.model}`;
  const unlinkLabel = t('devices.unlink.aria', { name });

  return (
    <li style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '6px 0', borderTop: divided ? '1px solid var(--border-default)' : 'none' }}>
      <span style={{ color: 'var(--text-muted)' }}>
        <Icon name="clock" size={20} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <span title={name} style={{ ...ONE_LINE, font: '600 15px/1.4 var(--font-sans)', color: 'var(--bf-ink)' }}>{name}</span>
        <span title={detail} style={{ ...ONE_LINE, font: 'var(--text-caption)', color: 'var(--text-muted)' }}>{detail}</span>
      </div>
      <button type="button" className="account-unlink" aria-label={unlinkLabel} title={unlinkLabel} onClick={onUnlink}>
        <Icon name="trash-2" size={20} />
      </button>
    </li>
  );
}
