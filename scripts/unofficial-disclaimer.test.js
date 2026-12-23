// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * unofficial-disclaimer AC1 (tech-plan.md) — the README opens with the statement:
 * the first prose paragraph (after the H1 and the tagline blockquote, before the
 * description "A six-language … catalog") says the project is an unofficial app,
 * not affiliated with, endorsed by or sponsored by Basic-Fit, and that Basic-Fit,
 * Matrix and ZIVA are names of their respective owners.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
const blocks = readme.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
const prose = blocks.filter((b) => !/^(#|>)/.test(b));

describe('README opening statement (AC1)', () => {
  const first = prose[0];

  it('the first prose paragraph is the statement, not the feature description', () => {
    expect(first).toMatch(/unofficial/i);
    expect(first).toMatch(/not affiliated with/i);
    expect(first).toMatch(/endorsed by/i);
    expect(first).toMatch(/sponsored by/i);
    expect(first).toMatch(/Basic-?Fit/);
  });

  it('says Basic-Fit, Matrix and ZIVA are names of their respective owners', () => {
    expect(first).toMatch(/Matrix/);
    expect(first).toMatch(/ZIVA/);
    expect(first).toMatch(/respective owners/i);
  });

  it('comes before the feature description and the first section', () => {
    expect(readme.indexOf(first)).toBeLessThan(readme.indexOf('A six-language'));
    expect(readme.indexOf(first)).toBeLessThan(readme.indexOf('\n## '));
  });
});
