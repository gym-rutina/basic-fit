import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { MemoryRouter } from '../test-utils/router.jsx';
import { SettingsScreen } from './SettingsScreen.jsx';
import { I18nProvider, UI_LOCALES, CATALOGS } from '../i18n/index.js';
import { copy } from '../test-utils/copy.js';

/**
 * unofficial-disclaimer AC2 / AC4 / AC5 (tech-plan.md) — the statement is one plain,
 * non-interactive line at the very bottom of Settings, in the UI language, with no
 * network and no account. Asserted on the catalog value BY KEY (copy()), so a
 * wording change is not a test change.
 */

const KEY = 'settings.unofficialDisclaimer';
const INTERACTIVE = 'a, button, input, select, textarea, summary, [role="button"], [role="link"], [role="switch"], [role="checkbox"], [tabindex]';

function renderSettings(locale = 'es') {
  return render(
    <I18nProvider initialLocale={locale}>
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/settings" element={<SettingsScreen />} />
        </Routes>
      </MemoryRouter>
    </I18nProvider>
  );
}

let fetchSpy;
beforeEach(() => {
  localStorage.clear();
  fetchSpy = vi.fn(() => Promise.reject(new Error('offline')));
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe.each(UI_LOCALES)('Settings in %s', (locale) => {
  const line = () => screen.getByText(copy(KEY, undefined, locale));

  it('shows the statement as one text node of plain body text (AC2, AC5)', () => {
    expect(CATALOGS[locale][KEY], `${locale}:${KEY} is not in the catalog`).toBeTruthy();
    renderSettings(locale);
    const el = line();
    expect(el.tagName).toBe('P');
    expect(el.children).toHaveLength(0);
    expect(el.querySelector('img, svg')).toBeNull();
    expect(el.closest(INTERACTIVE)).toBeNull();
    expect(el.closest('[aria-hidden="true"]')).toBeNull();
    expect(el.closest('[role="alert"], [role="status"], [role="dialog"], [aria-live]')).toBeNull();
  });

  it('sits below every other control, link and divider of the screen (AC2: after the last section)', () => {
    const { container } = renderSettings(locale);
    const el = line();
    const others = [...container.querySelectorAll(`${INTERACTIVE}, hr`)];
    expect(others.length).toBeGreaterThan(1);
    for (const other of others) {
      expect(other.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING, other.outerHTML.slice(0, 80)).toBeTruthy();
    }
  });

  it('is present with no network and no account, and the screen makes no request for it (AC2)', () => {
    renderSettings(locale);
    expect(line()).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('the statement never gets in the way (AC4)', () => {
  it('adds no dialog, alert, status or toast to Settings', () => {
    renderSettings('es');
    expect(screen.getByText(copy(KEY))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('adds no interactive element: no control, link or checkbox mentions the statement (AC2)', () => {
    const { container } = renderSettings('es');
    const text = copy(KEY);
    expect(screen.getByText(text)).toBeInTheDocument();
    for (const el of container.querySelectorAll(INTERACTIVE)) expect(el.textContent, el.outerHTML.slice(0, 80)).not.toContain(text);
  });

  it('follows the UI language switch in place (AC2)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    renderSettings('es');
    expect(screen.getByText(copy(KEY, undefined, 'es'))).toBeInTheDocument();
    await userEvent.setup().selectOptions(screen.getByRole('combobox'), 'en');
    expect(screen.getByText(copy(KEY, undefined, 'en'))).toBeInTheDocument();
    expect(screen.queryByText(copy(KEY, undefined, 'es'))).not.toBeInTheDocument();
  });
});
