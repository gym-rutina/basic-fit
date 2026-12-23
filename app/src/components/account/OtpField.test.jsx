import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OtpField } from './OtpField.jsx';
import { copy } from '../../test-utils/copy.js';

/**
 * account-and-devices-ui AC10 / D8 / D20 / D22 — the six boxes that act as ONE
 * field, shared by sign-in, restore and the Add watch dialog (tested once here).
 *
 * Contract (tech-plan §3.2): controlled `value` = the digits typed so far
 * (0..6 characters, always a string so "000123" keeps its zeros), `onChange(digits)`
 * with digits only, `labelledBy` = the id of the visible heading that names the
 * group. The component never submits anything: Verify / Link are the parent's
 * explicit buttons (D22).
 */

function Harness({ initial = '', onValue, ...rest }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <h2 id="otp-heading">Code heading</h2>
      <OtpField
        value={value}
        labelledBy="otp-heading"
        onChange={(next) => {
          setValue(next);
          onValue?.(next);
        }}
        {...rest}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

const boxes = () => screen.getAllByRole('textbox');
const box = (n) => screen.getByRole('textbox', { name: copy('account.code.digit', { n, total: 6 }) });
const value = () => screen.getByTestId('value').textContent;

describe('OtpField — structure and accessibility', () => {
  it('is one labelled group of six boxes, each with its own accessible name', () => {
    render(<Harness />);
    expect(screen.getByRole('group', { name: 'Code heading' })).toBeInTheDocument();
    expect(boxes()).toHaveLength(6);
    for (let n = 1; n <= 6; n += 1) expect(box(n)).toBeInTheDocument();
  });

  it('boxes are plain text inputs with a numeric keyboard: never masked, never type=number, no maxlength (autofill needs the whole code in box 1)', () => {
    render(<Harness initial="482019" />);
    for (const b of boxes()) {
      expect(b).toHaveAttribute('type', 'text');
      expect(b).toHaveAttribute('inputmode', 'numeric');
      expect(b).not.toHaveAttribute('maxlength');
      expect(b).toHaveAttribute('dir', 'ltr');
    }
    expect(boxes().map((b) => b.value)).toEqual(['4', '8', '2', '0', '1', '9']);
  });

  it('only box 1 asks for a one-time code (autocomplete)', () => {
    render(<Harness />);
    expect(box(1)).toHaveAttribute('autocomplete', 'one-time-code');
    for (let n = 2; n <= 6; n += 1) expect(box(n)).not.toHaveAttribute('autocomplete', 'one-time-code');
  });

  it('invalid marks every box aria-invalid and links the group to its message', () => {
    render(<Harness invalid describedBy="msg-id" />);
    for (const b of boxes()) expect(b).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('group', { name: 'Code heading' })).toHaveAttribute('aria-describedby', expect.stringContaining('msg-id'));
  });

  it('not invalid: no aria-invalid=true anywhere', () => {
    render(<Harness />);
    for (const b of boxes()) expect(b).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('readOnly (busy, or the code is used up) makes every box read-only but still shows the digits', () => {
    render(<Harness initial="123456" readOnly />);
    for (const b of boxes()) expect(b).toHaveAttribute('readonly');
    expect(boxes().map((b) => b.value).join('')).toBe('123456');
  });
});

describe('OtpField — typing', () => {
  it('typing digits fills the boxes in order and advances focus', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box(1));
    await user.keyboard('48');
    expect(value()).toBe('48');
    expect(box(3)).toHaveFocus();
    await user.keyboard('2019');
    expect(value()).toBe('482019');
    expect(box(6)).toHaveFocus();
  });

  it('the value is a STRING of the digits: "000123" keeps its zeros', async () => {
    const user = userEvent.setup();
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await user.click(box(1));
    await user.keyboard('000123');
    expect(onValue).toHaveBeenLastCalledWith('000123');
    expect(typeof onValue.mock.calls.at(-1)[0]).toBe('string');
  });

  it('ignores a non-digit with no change and no message', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box(1));
    await user.keyboard('a-');
    expect(value()).toBe('');
    await user.keyboard('7x');
    expect(value()).toBe('7');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('never holds more than six digits and never submits by itself (D22: a pasted typo would burn an attempt)', async () => {
    const user = userEvent.setup();
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await user.click(box(1));
    await user.paste('12345678');
    expect(value()).toBe('123456');
    expect(onValue.mock.calls.every(([v]) => /^\d{0,6}$/.test(v))).toBe(true);
  });
});

describe('OtpField — paste and autofill (AC10)', () => {
  it('pasting "123 456" fills all six, whatever the separator, and focuses the last box', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box(3));
    await user.paste('123 456');
    expect(value()).toBe('123456');
    expect(box(6)).toHaveFocus();
  });

  it('pasting "123-456" works the same', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box(1));
    await user.paste('123-456');
    expect(value()).toBe('123456');
  });

  it('a one-time-code autofill inserts the whole code into box 1: all six fill', () => {
    render(<Harness />);
    fireEvent.change(box(1), { target: { value: '482019' } });
    expect(value()).toBe('482019');
    expect(boxes().map((b) => b.value)).toEqual(['4', '8', '2', '0', '1', '9']);
  });

  it('a short paste fills from the box in focus onward and moves to the next empty box', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box(1));
    await user.keyboard('12');
    expect(box(3)).toHaveFocus();
    await user.paste('34');
    expect(value()).toBe('1234');
    expect(box(5)).toHaveFocus();
  });

  it('a paste with no digit changes nothing', async () => {
    const user = userEvent.setup();
    render(<Harness initial="12" />);
    await user.click(box(3));
    await user.paste('abc');
    expect(value()).toBe('12');
  });
});

describe('OtpField — keys (AC10: Backspace goes back; ← → Home End move without editing)', () => {
  it('Backspace in a filled box clears it and stays', async () => {
    const user = userEvent.setup();
    render(<Harness initial="12" />);
    await user.click(box(2));
    await user.keyboard('{Backspace}');
    expect(value()).toBe('1');
    expect(box(2)).toHaveFocus();
  });

  it('Backspace in an empty box moves back one box and clears it', async () => {
    const user = userEvent.setup();
    render(<Harness initial="123" />);
    await user.click(box(4));
    await user.keyboard('{Backspace}');
    expect(value()).toBe('12');
    expect(box(3)).toHaveFocus();
  });

  it('arrows, Home and End move focus and never edit', async () => {
    const user = userEvent.setup();
    render(<Harness initial="1234" />);
    await user.click(box(3));
    await user.keyboard('{ArrowLeft}');
    expect(box(2)).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(box(4)).toHaveFocus();
    await user.keyboard('{Home}');
    expect(box(1)).toHaveFocus();
    await user.keyboard('{End}');
    expect(box(6)).toHaveFocus();
    expect(value()).toBe('1234');
  });
});

describe('OtpField — read-only', () => {
  it('typing into a read-only field changes nothing', async () => {
    const user = userEvent.setup();
    render(<Harness initial="12" readOnly />);
    await user.click(box(3));
    await user.keyboard('345');
    expect(value()).toBe('12');
  });
});
