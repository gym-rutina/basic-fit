import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PageShell, PAGE_BOTTOM_CLEARANCE } from './PageShell.jsx';
import { CenteredState } from './CenteredState.jsx';

/**
 * tech-debt-cleanup Gate C / F4. PageShell and CenteredState replace 15
 * hand-typed wrappers. The refactor must keep every screen's computed style,
 * so the contract here is the style each wrapper used to type out — in
 * particular each screen's OWN literal paddingBottom (90/100/158/160), which
 * the shell must pass through untouched rather than unify.
 */
describe('PageShell', () => {
  it('renders children in a full-height grey page by default', () => {
    render(<PageShell bottomPad={90} data-testid="shell"><p>hello</p></PageShell>);
    const shell = screen.getByTestId('shell');
    expect(shell).toContainElement(screen.getByText('hello'));
    expect(shell.style.background).toBe('var(--bf-grey-1)');
    expect(shell.style.minHeight).toBe('100vh');
  });

  it.each([90, 100, 158, 160])('passes a numeric bottomPad of %i through as px, unchanged', (px) => {
    render(<PageShell bottomPad={px} data-testid="shell" />);
    expect(screen.getByTestId('shell').style.paddingBottom).toBe(`${px}px`);
  });

  // The fixture must not be constant-foldable: jsdom's cssstyle rewrites
  // `calc(100px + 8px)` to `calc(108px)` on read-back, which would test the
  // CSS parser, not PageShell. ActiveSessionScreen's real value uses var() too.
  it('accepts a string bottomPad verbatim (ImportScreen used \'100px\', others calc())', () => {
    render(<PageShell bottomPad="calc(var(--tab-bar-height) + 8px)" data-testid="shell" />);
    expect(screen.getByTestId('shell').style.paddingBottom).toBe('calc(var(--tab-bar-height) + 8px)');
  });

  it('supports the white background ImportScreen used', () => {
    render(<PageShell bottomPad={100} background="white" data-testid="shell" />);
    expect(screen.getByTestId('shell').style.background).toBe('var(--bf-white)');
  });

  it('lets a screen add its own style without losing the shell defaults', () => {
    render(<PageShell bottomPad={90} style={{ display: 'flex' }} data-testid="shell" />);
    const shell = screen.getByTestId('shell');
    expect(shell.style.display).toBe('flex');
    expect(shell.style.minHeight).toBe('100vh');
  });

  it('exposes the shared tab-bar clearance HomeScreen used to type as 90px', () => {
    expect(PAGE_BOTTOM_CLEARANCE).toBe(90);
  });
});

describe('CenteredState', () => {
  it('renders icon, title, body and an action — the empty/error block three screens duplicated', async () => {
    const onAction = vi.fn();
    render(
      <CenteredState
        icon="alert-triangle"
        title="Algo falló"
        body="Vuelve a intentarlo"
        action={<button type="button" onClick={onAction}>Reintentar</button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Algo falló' })).toBeInTheDocument();
    expect(screen.getByText('Vuelve a intentarlo')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('works without a body or action (ProgressScreen empty state)', () => {
    render(<CenteredState icon="alert-triangle" title="Nada aún" />);
    expect(screen.getByRole('heading', { name: 'Nada aún' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('centres its content in a full-height page, like the wrappers it replaces', () => {
    render(<CenteredState icon="alert-triangle" title="x" data-testid="centered" />);
    const el = screen.getByTestId('centered');
    expect(el.style.minHeight).toBe('100vh');
    expect(el.style.alignItems).toBe('center');
    expect(el.style.justifyContent).toBe('center');
    expect(el.style.textAlign).toBe('center');
  });
});
