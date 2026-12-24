import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { useI18n } from '../../i18n/index.js';
import { useBackend } from '../../lib/backend/BackendProvider.jsx';
import { useSync } from '../../lib/sync/SyncProvider.jsx';
import { getPendingState } from '../../lib/account/pendingState.js';
import { isDeadToken } from './errorText.js';

const ONE_LINE = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

/**
 * The Settings entry to `/account` (AC7). Render only with a remote backend.
 * The one request Settings ever makes: a stored deletion date too old to trust
 * is refreshed once (AC39).
 */
export function SettingsAccountRow() {
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const { client, session, refreshSession, deletionRequested } = useBackend();
  const pending = getPendingState(session?.account, { deletionRequested });
  const refreshed = useRef(false);
  const { state } = useSync();

  useEffect(() => {
    if (refreshed.current || pending.status !== 'unknown') return;
    refreshed.current = true;
    client.getAccount().then(
      () => refreshSession(),
      (err) => refreshSession(isDeadToken(err) ? 'ended' : undefined)
    );
  }, []);

  const isPending = pending.status === 'pending';
  let subtitle = session ? session.account.email : t('settings.account.signedOut');
  const blocked = state?.error === 'full' || state?.error === 'update';
  const attention = !isPending && Boolean(session?.account.syncEnabled && state?.loaded && (blocked || !state.setUp));
  if (attention) subtitle = t('sync.settings.attention');
  if (isPending) {
    subtitle = pending.date
      ? t('settings.account.pending', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(pending.date)) })
      : t('settings.account.pendingNoDate');
  }

  return (
    <button
      type="button"
      onClick={() => navigate('/account')}
      style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 44, marginTop: 'var(--space-5)' }}
      className="account-entry"
    >
      <Icon name="user" size={20} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', font: 'var(--text-body)', color: 'var(--bf-ink)' }}>{t('settings.account.title')}</span>
        <span
          style={{ display: 'block', font: 'var(--text-body-sm)', color: isPending || (attention && blocked) ? 'var(--bf-danger)' : 'var(--text-muted)', ...(isPending || attention ? null : ONE_LINE) }}
        >
          {subtitle}
        </span>
      </span>
      <Icon name="chevron-right" size={20} />
    </button>
  );
}
