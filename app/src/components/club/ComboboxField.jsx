import React from 'react';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { useI18n } from '../../i18n/index.js';

const LABEL_STYLE = {
  font: 'var(--text-label)',
  letterSpacing: 'var(--tracking-label)',
  textTransform: 'uppercase',
  color: 'var(--text-muted)',
  display: 'block',
  marginBottom: 8,
};

const INPUT_STYLE = {
  border: 'none',
  outline: 'none',
  flex: 1,
  minWidth: 0,
  background: 'transparent',
  font: '400 15px/1.3 var(--font-sans)',
  color: 'var(--bf-ink)',
};

const inputWrap = (disabled) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  border: '1px solid ' + (disabled ? 'var(--border-default)' : 'var(--border-control)'),
  borderRadius: 'var(--radius-control)',
  padding: '11px 14px',
  background: disabled ? 'var(--bf-grey-1)' : 'var(--bf-white)',
});

const optionRow = (highlighted) => ({
  padding: '10px 12px',
  cursor: 'pointer',
  borderRadius: 'var(--radius-control)',
  background: highlighted ? 'var(--bf-purple-tint)' : 'transparent',
});

/**
 * One field of the club picker's country → city → club chain: label, search
 * input (ARIA combobox), listbox of options and the persistent results-count
 * live region. ClubPickerSheet owns the cascade state; this component owns the
 * markup that was copy-pasted three times.
 *
 * The ids and ARIA wiring are a contract several suites query:
 *   input    `club-picker-<fieldName>`           role="combobox",
 *            aria-expanded / aria-controls / aria-activedescendant
 *   listbox  `club-picker-<fieldName>-listbox`
 *   option   `club-picker-<fieldName>-option-<i>`
 *
 * `disabled` is tri-state on purpose: `undefined` (the first field, which can
 * never be disabled) emits neither `disabled` nor `aria-disabled`; a boolean
 * emits both. A disabled field renders no listbox and no results count.
 *
 * Props
 *   fieldName, label            id stem / visible label (also the aria-label)
 *   value, onValueChange(text)  the query text
 *   onFocus, onKeyDown          field behaviour owned by the sheet
 *   expanded, activeIndex       listbox open? highlighted option
 *   options, optionKey, isSelected, onPick, renderOption, optionAriaLabel?, optionStyle?
 *   listMaxHeight               px cap of the scrolling listbox
 *   placeholder?, disabled?     input state
 *   trailing?                   node inside the input frame (e.g. «change»)
 *   hint?                       node under the frame (e.g. «select a country first»)
 *   emptyState?                 inside the listbox when there are no options
 *   afterList?                  after the listbox while it is open
 */
export function ComboboxField({
  fieldName,
  label,
  value,
  onValueChange,
  onFocus,
  onKeyDown,
  expanded,
  activeIndex,
  options,
  optionKey,
  isSelected,
  onPick,
  renderOption,
  optionAriaLabel,
  optionStyle,
  listMaxHeight,
  placeholder,
  disabled,
  trailing,
  hint,
  emptyState,
  afterList,
}) {
  const { t } = useI18n();
  const base = `club-picker-${fieldName}`;
  const listboxId = `${base}-listbox`;
  const optionId = (i) => `${base}-option-${i}`;
  const open = expanded && !disabled;

  return (
    <div style={{ marginTop: 'var(--space-5)' }}>
      <label style={LABEL_STYLE} htmlFor={base}>
        {label}
      </label>
      <div style={inputWrap(disabled)}>
        <Icon name="search" size={18} style={{ color: disabled ? 'var(--text-muted)' : 'var(--bf-purple)', flexShrink: 0 }} />
        <input
          id={base}
          role="combobox"
          aria-label={label}
          aria-expanded={expanded}
          aria-controls={listboxId}
          aria-disabled={disabled}
          disabled={disabled}
          aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          value={value}
          placeholder={placeholder}
          onFocus={onFocus}
          onChange={(e) => onValueChange(e.target.value)}
          onKeyDown={onKeyDown}
          style={INPUT_STYLE}
        />
        {trailing}
      </div>
      {hint}
      {open && (
        <>
          <div id={listboxId} role="listbox" aria-label={label} style={{ marginTop: 6, maxHeight: listMaxHeight, overflowY: 'auto' }}>
            {options.map((option, i) => (
              <div
                key={optionKey(option)}
                id={optionId(i)}
                role="option"
                aria-selected={isSelected(option)}
                aria-label={optionAriaLabel ? optionAriaLabel(option) : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(option)}
                style={{ ...optionRow(i === activeIndex), ...optionStyle }}
              >
                {renderOption(option)}
              </div>
            ))}
            {options.length === 0 && emptyState}
          </div>
          {afterList}
        </>
      )}
      {/* Persistent while the field is enabled, NOT gated on `expanded`: a
          selection collapses the field in the SAME render as the option count
          changing, and a live region that unmounts in that instant announces
          nothing — screen readers need the node to still exist to read the
          update (R5.4/AC46, "on every filter change"). */}
      {!disabled && (
        <div className="sr-only" aria-live="polite">
          {t('club.resultsCount', { n: options.length })}
        </div>
      )}
    </div>
  );
}
