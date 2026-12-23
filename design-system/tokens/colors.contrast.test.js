import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** ST-003 — muted text must reach WCAG AA (4.5:1) on every surface it sits on. */
const CSS = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'colors.css'), 'utf8');
const TOKENS = Object.fromEntries([...CSS.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

const resolve = (name) => {
  const value = TOKENS[name];
  const alias = /^var\((--[\w-]+)\)$/.exec(value);
  return alias ? resolve(alias[1]) : value;
};

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('--text-muted contrast', () => {
  it.each([
    '--bf-white',
    '--bf-grey-1', // page background
    '--bf-purple-tint', // selected/active rows, recommended ChoiceCard, highlighted club option
    '--bf-danger-tint', // import error box hint
  ])('is at least 4.5:1 on %s', (surface) => {
    // Every surface here is lighter than the text, so it is the ratio's numerator.
    const ratio = (luminance(resolve(surface)) + 0.05) / (luminance(resolve('--text-muted')) + 0.05);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});
