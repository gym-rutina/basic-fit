import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { useI18n } from '../../i18n/index.js';

const LENGTH = 6;
const toCells = (value) => Array.from({ length: LENGTH }, (_, i) => value[i] ?? '');
const digitsOf = (text) => text.replace(/\D/g, '');

/**
 * Six single-digit boxes that act as ONE field (account-and-devices-ui D20):
 * sign-in, restore and Add watch. `value` is the digits joined, always a string
 * (zeros kept); six characters means complete. It never submits by itself (D22).
 * The ref exposes `focus()`: box 1, its digit selected.
 */
export const OtpField = forwardRef(function OtpField(
  { value, onChange, labelledBy, describedBy, invalid = false, readOnly = false },
  ref
) {
  const { t } = useI18n();
  const inputs = useRef([]);
  // The boxes can hold a gap (Backspace in the middle), which the joined value cannot.
  const [stored, setStored] = useState(() => toCells(value));
  const cells = stored.join('') === value ? stored : toCells(value);

  const focusBox = (i) => {
    const input = inputs.current[Math.min(Math.max(i, 0), LENGTH - 1)];
    input.focus();
    input.select();
  };
  useImperativeHandle(ref, () => ({ focus: () => focusBox(0) }), []);

  const commit = (next) => {
    setStored(next);
    onChange(next.join(''));
  };
  const set = (i, digit) => {
    const next = [...cells];
    next[i] = digit;
    commit(next);
  };
  const type = (i, digit) => {
    set(i, digit);
    focusBox(i + 1);
  };
  /** Paste or autofill: a whole code starts at box 1, a shorter one at `from`. */
  const fill = (from, digits) => {
    const start = digits.length >= LENGTH ? 0 : from;
    const next = [...cells];
    [...digits.slice(0, LENGTH - start)].forEach((d, k) => {
      next[start + k] = d;
    });
    commit(next);
    const empty = next.indexOf('');
    focusBox(empty === -1 ? LENGTH - 1 : empty);
  };

  const handleChange = (i, raw) => {
    if (readOnly) return;
    const digits = digitsOf(raw);
    if (!digits) {
      if (raw === '') set(i, '');
    } else if (digits.length >= LENGTH) fill(0, digits);
    else if (i === LENGTH - 1) type(i, digits.slice(-1));
    else if (digits.length === 1) type(i, digits);
    else fill(i, digits);
  };

  const handlePaste = (i, event) => {
    event.preventDefault();
    const digits = digitsOf(event.clipboardData.getData('text'));
    if (!readOnly && digits) fill(i, digits);
  };

  const handleKeyDown = (i, event) => {
    const { key } = event;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^\d$/.test(key)) {
      // Handled here so retyping the digit already in the box still advances.
      event.preventDefault();
      if (!readOnly) type(i, key);
      return;
    }
    const target = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: LENGTH - 1 }[key];
    if (target !== undefined) {
      event.preventDefault();
      focusBox(target);
    } else if (key === 'Backspace') {
      event.preventDefault();
      if (readOnly) return;
      if (cells[i]) set(i, '');
      else if (i > 0) {
        set(i - 1, '');
        focusBox(i - 1);
      }
    }
  };

  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      style={{ display: 'flex', gap: 'clamp(4px, calc(100vw - 336px), 8px)' }}
    >
      {cells.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            inputs.current[i] = el;
          }}
          className="otp-box"
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          enterKeyHint={i === LENGTH - 1 ? 'done' : 'next'}
          dir="ltr"
          value={digit}
          readOnly={readOnly}
          aria-label={t('account.code.digit', { n: i + 1, total: LENGTH })}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => handleChange(i, e.target.value)}
          onPaste={(e) => handlePaste(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
});
