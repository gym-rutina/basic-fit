import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OptionButton } from './OptionButton.jsx';

/**
 * tech-debt-cleanup Gate C / F6. The "selected option" radio button was
 * hand-copied in ActiveSessionScreen (difficulty), HistoryScreen (program
 * filter) and LibraryScreen (successor pick). The shared part is the SELECTION
 * contract (role/aria + purple selected look + 44px target); each call site
 * keeps its own padding / font / layout through `padding` and `style`.
 */
describe('OptionButton', () => {
  it('is a radio whose aria-checked mirrors `selected`', () => {
    const { rerender } = render(<OptionButton selected={false} onSelect={() => {}}>A</OptionButton>);
    const radio = screen.getByRole('radio', { name: 'A' });
    expect(radio).toHaveAttribute('aria-checked', 'false');
    expect(radio).toHaveAttribute('type', 'button');
    rerender(<OptionButton selected onSelect={() => {}}>A</OptionButton>);
    expect(screen.getByRole('radio', { name: 'A' })).toHaveAttribute('aria-checked', 'true');
  });

  it('calls onSelect on click', async () => {
    const onSelect = vi.fn();
    render(<OptionButton selected={false} onSelect={onSelect}>A</OptionButton>);
    await userEvent.setup().click(screen.getByRole('radio'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('selected: 2px purple border, purple tint background, dark purple text', () => {
    render(<OptionButton selected onSelect={() => {}}>A</OptionButton>);
    const { style } = screen.getByRole('radio');
    expect(style.border).toBe('2px solid var(--bf-purple)');
    expect(style.background).toBe('var(--bf-purple-tint)');
    expect(style.color).toBe('var(--bf-purple-dark)');
  });

  it('unselected: 1px control border on white, ink text', () => {
    render(<OptionButton selected={false} onSelect={() => {}}>A</OptionButton>);
    const { style } = screen.getByRole('radio');
    expect(style.border).toBe('1px solid var(--border-control)');
    expect(style.background).toBe('var(--bf-white)');
    expect(style.color).toBe('var(--bf-ink)');
  });

  it('keeps a 44px minimum touch target unless a call site overrides it', () => {
    const { rerender } = render(<OptionButton selected={false} onSelect={() => {}}>A</OptionButton>);
    expect(screen.getByRole('radio').style.minHeight).toBe('44px');
    rerender(<OptionButton selected={false} onSelect={() => {}} minHeight={48}>A</OptionButton>);
    expect(screen.getByRole('radio').style.minHeight).toBe('48px');
  });

  it('each call site keeps its own padding and font', () => {
    render(
      <OptionButton selected={false} onSelect={() => {}} padding="10px 12px" style={{ font: '600 14px/1.3 var(--font-sans)', textAlign: 'left' }}>
        A
      </OptionButton>,
    );
    const { style } = screen.getByRole('radio');
    expect(style.padding).toBe('10px 12px');
    expect(style.font).toBe('600 14px/1.3 var(--font-sans)');
    expect(style.textAlign).toBe('left');
  });

  it('a call-site style cannot override the selected/unselected look', () => {
    render(<OptionButton selected onSelect={() => {}} style={{ border: '9px dotted red', background: 'red' }}>A</OptionButton>);
    const { style } = screen.getByRole('radio');
    expect(style.border).toBe('2px solid var(--bf-purple)');
    expect(style.background).toBe('var(--bf-purple-tint)');
  });
});
