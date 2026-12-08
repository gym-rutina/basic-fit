import React from 'react';
import { Icon } from '../../../design-system/components/primitives/Icon.jsx';

const ICON_COLOR = {
  muted: 'var(--text-muted)',
  danger: 'var(--bf-danger)',
};

/**
 * Full-height, centred empty/error state: icon, heading, optional body and
 * optional action. Replaces the block HomeScreen (load error), HistoryScreen
 * and ProgressScreen (empty) each typed out.
 *
 * With an `action` it is the error layout (looser heading gap, wider body,
 * space before the button); without one it is the compact empty layout —
 * exactly the two spacings the original call sites used.
 * Extra props land on the root element.
 */
export function CenteredState({ icon, tone = 'muted', title, body, action, ...rest }) {
  return (
    <div
      {...rest}
      style={{
        background: 'var(--bf-grey-1)',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        paddingBlock: 'var(--page-gutter)',
        paddingInline: 'var(--page-pad-x)',
        textAlign: 'center',
      }}
    >
      <div style={{ color: ICON_COLOR[tone], marginBottom: 12 }}>
        <Icon name={icon} size={36} />
      </div>
      <h2 style={{ font: 'var(--text-h3)', color: 'var(--bf-ink)', margin: action ? '0 0 8px' : '0 0 6px' }}>{title}</h2>
      {body && (
        <p
          style={{
            font: 'var(--text-body-sm)',
            color: 'var(--text-muted)',
            maxWidth: action ? 320 : 280,
            ...(action ? { margin: '0 0 20px' } : {}),
          }}
        >
          {body}
        </p>
      )}
      {action}
    </div>
  );
}
