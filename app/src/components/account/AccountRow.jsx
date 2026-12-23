import React from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { useI18n } from '../../i18n/index.js';
import { BUSY, CAPTION } from './styles.js';

/** Email and the one Sign out control, shared by the signed-in and pending views. */
export function AccountRow({ email, signingOut, onSignOut, refreshFailed }) {
  const { t } = useI18n();
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Icon name="user" size={20} />
        <span dir="ltr" style={{ flex: 1, minWidth: 0, font: '600 15px/1.4 var(--font-sans)', color: 'var(--bf-ink)', wordBreak: 'break-all' }}>
          {email}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={signingOut}
          onClick={onSignOut}
          style={{ minHeight: 44, flexShrink: 0, ...(signingOut ? BUSY : null) }}
        >
          {t(signingOut ? 'account.signingOut' : 'account.signOut')}
        </Button>
      </div>
      {refreshFailed && <p style={CAPTION}>{t('account.refreshFailed')}</p>}
    </>
  );
}
