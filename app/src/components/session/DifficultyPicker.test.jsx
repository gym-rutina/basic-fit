import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DifficultyPicker } from './DifficultyPicker.jsx';
import { I18nProvider, CATALOGS } from '../../i18n/index.js';

/**
 * tech-debt-cleanup Gate C / F3. Leaves extracted from ActiveSessionScreen
 * read the language from useI18n() — they are NOT handed `t`/`locale` props
 * any more. Rendering with only {value, onChange} under a provider proves it.
 */
describe('DifficultyPicker', () => {
  it.each(['es', 'en', 'fr'])('labels the group and its three levels in the provider locale (%s)', (locale) => {
    render(
      <I18nProvider initialLocale={locale}>
        <DifficultyPicker value={null} onChange={() => {}} />
      </I18nProvider>,
    );
    const c = CATALOGS[locale];
    expect(screen.getByRole('radiogroup', { name: c['session.difficultyQuestion'] })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual([c['difficulty.easy'], c['difficulty.normal'], c['difficulty.hard']]);
  });

  it('marks only the current value as checked', () => {
    render(
      <I18nProvider initialLocale="en">
        <DifficultyPicker value="normal" onChange={() => {}} />
      </I18nProvider>,
    );
    const checked = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'));
    expect(checked).toEqual(['false', 'true', 'false']);
  });

  it('reports the internal token (easy|normal|hard), never the display label', async () => {
    const onChange = vi.fn();
    render(
      <I18nProvider initialLocale="be">
        <DifficultyPicker value={null} onChange={onChange} />
      </I18nProvider>,
    );
    await userEvent.setup().click(screen.getAllByRole('radio')[2]);
    expect(onChange).toHaveBeenCalledWith('hard');
  });
});
