import { describe, it, expect } from 'vitest';
import { Z } from './zLayers.js';

/**
 * tech-debt-cleanup Gate C / F10 — the stacking scale is one numeric table.
 * The numbers are the ones the screens already shipped with (behaviour-
 * preserving refactor): changing any of them re-orders live overlays.
 * They are plain numbers, not CSS vars, because HomeScreen.test.jsx parses
 * the rendered zIndex with parseInt().
 */
describe('Z layers', () => {
  it('keeps the exact values the screens shipped with', () => {
    expect(Z).toEqual({ sticky: 100, pinnedBar: 150, tabBar: 200, sheet: 300, onboarding: 400 });
  });

  it('stacks sticky header < pinned bar < tab bar < sheets < onboarding', () => {
    expect(Z.sticky).toBeLessThan(Z.pinnedBar);
    expect(Z.pinnedBar).toBeLessThan(Z.tabBar);
    expect(Z.tabBar).toBeLessThan(Z.sheet);
    expect(Z.sheet).toBeLessThan(Z.onboarding);
  });

  it('every layer is a number (consumers parseInt the rendered style)', () => {
    for (const v of Object.values(Z)) expect(typeof v).toBe('number');
  });
});
