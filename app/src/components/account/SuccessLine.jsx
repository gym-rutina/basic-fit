import React from 'react';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';

export function SuccessLine({ children }) {
  return (
    <p style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bf-success-tint)', borderRadius: 'var(--radius-md)', padding: 8, font: 'var(--text-body-sm)', color: 'var(--bf-ink)', margin: '8px 0' }}>
      <Icon name="check-circle" size={16} />
      {children}
    </p>
  );
}
