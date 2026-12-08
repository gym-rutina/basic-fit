import React from 'react';

/**
 * One option of a single-choice group (`role="radiogroup"` parent supplied by
 * the call site). It owns only the SELECTION contract: `role="radio"` +
 * `aria-checked`, a 44px touch target, and the purple selected look
 * (2px `--bf-purple` border, tint background, dark-purple text) against the
 * 1px control border on white when unselected.
 *
 * Each call site keeps its own geometry through `padding` and `style`
 * (font, letterSpacing, flex, textAlign…). The state styles are applied LAST so
 * a call-site `style` can never break the selected look.
 */
export function OptionButton({ selected, onSelect, minHeight = 44, padding, style, children, ...rest }) {
  return (
    <button
      {...rest}
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      style={{
        minHeight,
        padding,
        borderRadius: 'var(--radius-control)',
        cursor: 'pointer',
        ...style,
        border: selected ? '2px solid var(--bf-purple)' : '1px solid var(--border-control)',
        background: selected ? 'var(--bf-purple-tint)' : 'var(--bf-white)',
        color: selected ? 'var(--bf-purple-dark)' : 'var(--bf-ink)',
      }}
    >
      {children}
    </button>
  );
}
