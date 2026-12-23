import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../../design-system/components/primitives/Icon.jsx';
import { useI18n } from '../i18n/index.js';

/** The "‹ Back" control of a routed sub-screen (ScreenHeader `leading`): one history entry back. */
export function ScreenBackButton() {
  const navigate = useNavigate();
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => navigate(-1)}
      style={{
        all: 'unset',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        color: 'var(--text-muted)',
        font: 'var(--text-body-sm)',
        marginBottom: 10,
        minHeight: 44,
      }}
    >
      <Icon name="chevron-left" size={16} /> {t('common.back')}
    </button>
  );
}
