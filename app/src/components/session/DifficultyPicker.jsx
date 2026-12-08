import React from 'react';
import { OptionButton } from '../OptionButton.jsx';
import { difficultyLevels } from '../../lib/difficulty.js';
import { useI18n } from '../../i18n/index.js';

/**
 * Text-only difficulty picker — no emoji/icon (project's no-emoji-as-icons
 * policy; a11y: difficulty is never color/icon-only). Reads the language from
 * useI18n(); reports the internal token (`easy|normal|hard`), never the label.
 */
export function DifficultyPicker({ value, onChange }) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t('session.difficultyQuestion')} style={{ display: 'flex', gap: 8 }}>
      {difficultyLevels(t).map((d) => (
        <OptionButton
          key={d.id}
          selected={value === d.id}
          onSelect={() => onChange(d.id)}
          padding="10px 4px"
          style={{ flex: 1, font: '700 13px/1.2 var(--font-sans)', letterSpacing: '.02em' }}
        >
          {d.label}
        </OptionButton>
      ))}
    </div>
  );
}
