import React from 'react';
import { ConfirmSheet } from '../ConfirmSheet.jsx';
import { useI18n } from '../../i18n/index.js';

const TEXT = { font: 'var(--text-body-sm)', color: 'var(--bf-ink-2)', margin: '0 0 var(--space-4)' };
const CELL = { padding: '4px 0', textAlign: 'right' };
const HEAD = { padding: '4px 0', textAlign: 'left', fontWeight: 600 };

/** S10 — what goes to the cloud, and the explicit agreement (AC5). */
export function ConsentSheet({ sheet, onAgree, onCancel }) {
  const { t } = useI18n();
  return (
    <ConfirmSheet
      key="consent"
      role="dialog"
      title={t('sync.consent.title')}
      primaryLabel={t(sheet.busy ? 'sync.turningOn' : 'sync.consent.agree')}
      onPrimary={onAgree}
      onCancel={onCancel}
      busy={sheet.busy}
      error={sheet.error}
    >
      <p style={{ ...TEXT, marginBottom: 4 }}>{t('sync.consent.intro')}</p>
      <ul style={{ ...TEXT, paddingLeft: 20 }}>
        <li>{t('sync.consent.routines')}</li>
        <li>{t('sync.consent.settings')}</li>
        <li>{t('sync.consent.watch')}</li>
      </ul>
      <p style={TEXT}>{t('sync.consent.noLink')}</p>
      <p style={TEXT}>{t('sync.consent.off')}</p>
    </ConfirmSheet>
  );
}

/** S11 — both sides' counts before the first combine (AC1, AC23). */
export function CombineSheet({ sheet, onCombine, onCancel }) {
  const { t } = useI18n();
  const { phone, cloud, otherAccount, hasCurrent } = sheet.info;
  return (
    <ConfirmSheet
      key="combine"
      role="dialog"
      title={t('sync.combine.title')}
      primaryLabel={t(sheet.busy ? 'sync.combine.busy' : 'sync.combine.action')}
      onPrimary={onCombine}
      onCancel={onCancel}
      busy={sheet.busy}
      error={sheet.error}
    >
      {otherAccount && <p style={{ ...TEXT, color: 'var(--bf-ink)' }}>{t('sync.combine.otherAccount')}</p>}
      <table style={{ ...TEXT, width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <td />
            <th scope="col" style={{ ...CELL, fontWeight: 600 }}>{t('sync.combine.routines')}</th>
            <th scope="col" style={{ ...CELL, fontWeight: 600 }}>{t('sync.combine.workouts')}</th>
          </tr>
        </thead>
        <tbody>
          {[['sync.combine.phone', phone], ['sync.combine.cloud', cloud]].map(([key, side]) => (
            <tr key={key}>
              <th scope="row" style={HEAD}>{t(key)}</th>
              <td style={CELL}>{side.rutinas}</td>
              <td style={CELL}>{side.sessions}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={TEXT}>{t('sync.combine.body')}</p>
      {hasCurrent && <p style={TEXT}>{t('sync.combine.current')}</p>}
      <p style={TEXT}>{t('sync.combine.twice')}</p>
    </ConfirmSheet>
  );
}
