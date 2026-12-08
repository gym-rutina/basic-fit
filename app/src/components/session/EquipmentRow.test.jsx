import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EquipmentRow } from './EquipmentRow.jsx';
import { I18nProvider } from '../../i18n/index.js';
import { getEquipmentById, equipmentDisplayName } from '../../data/equipment.js';

/**
 * tech-debt-cleanup Gate C / F3. EquipmentRow is extracted from
 * ActiveSessionScreen and takes its language from useI18n(): no `t`/`locale`
 * props. The three display states (unresolved id / gear / catalog machine)
 * keep their behaviour; the locale now comes from the provider.
 */
const GEAR = { id: 'cuerda-1', kind: 'gear', names: { es: 'Cuerda de saltar', en: 'Jump rope', fr: 'Corde à sauter' } };
const MACHINE = getEquipmentById('g3-s70');

const renderRow = (ex, { locale = 'es', extraEquipment = [] } = {}) =>
  render(
    <I18nProvider initialLocale={locale}>
      <EquipmentRow ex={ex} extraEquipment={extraEquipment} reporting={null} />
    </I18nProvider>,
  );

describe('EquipmentRow', () => {
  it('renders an unresolved id as plain text with no dialog trigger', () => {
    renderRow({ equipmentId: 'mancuerna-libre-15kg', name: 'Curl' });
    expect(screen.getByText('mancuerna-libre-15kg')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['es', 'Cuerda de saltar'],
    ['en', 'Jump rope'],
    ['fr', 'Corde à sauter'],
  ])('renders gear name-only in the provider locale (%s)', (locale, expected) => {
    renderRow({ equipmentId: GEAR.id, name: 'Saltos' }, { locale, extraEquipment: [GEAR] });
    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each(['es', 'en', 'nl'])('renders a catalog machine as a reference-sheet trigger named in the provider locale (%s)', (locale) => {
    renderRow({ equipmentId: MACHINE.id, name: 'Prensa', technique: [] }, { locale });
    const trigger = screen.getByRole('button', { name: new RegExp(MACHINE.modelCode) });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger.textContent).toContain(equipmentDisplayName(MACHINE, locale));
  });
});
