// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

/**
 * tech-debt-cleanup Gates F + H (audit F2, F24; owner decision 2026-10-23).
 *
 * The deploy workflow publishes to GitHub Pages. Until now it ran
 * `npm ci && npm run build` and nothing else, so a red suite — or invalid
 * data — could ship. The gate the project declares (`.tlk/PROJECT.md`:
 * `npm run validate-data && npm test`) must stand in front of the build, and the
 * job must not pay for things a static build never uses.
 *
 * This reads the workflow as DATA (parsed YAML), not as text: it asserts what
 * the pipeline does, so a reformat or a renamed step cannot break it, while
 * dropping the gate, reordering it behind the build, or purging a file that no
 * longer exists can.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflow = yaml.load(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'deploy.yml'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const steps = workflow.jobs.build.steps;

const indexOfRun = (re) => steps.findIndex((s) => typeof s.run === 'string' && re.test(s.run.trim()));

describe('deploy workflow — regression gate before the build (F2)', () => {
  const validate = indexOfRun(/^npm run validate-data$/);
  const test = indexOfRun(/^npm test$/);
  const build = indexOfRun(/^npm run build$/);
  const install = indexOfRun(/^npm ci$/);

  it('runs validate-data, npm test and the build as separate steps', () => {
    expect(validate).toBeGreaterThanOrEqual(0);
    expect(test).toBeGreaterThanOrEqual(0);
    expect(build).toBeGreaterThanOrEqual(0);
  });

  it('installs first, then validates data and runs the suite, and only then builds', () => {
    expect(install).toBeGreaterThanOrEqual(0);
    expect(install).toBeLessThan(validate);
    expect(install).toBeLessThan(test);
    expect(validate).toBeLessThan(build);
    expect(test).toBeLessThan(build);
  });

  it('a failing gate step stops the deploy (no continue-on-error on validate / test / build)', () => {
    for (const i of [validate, test, build]) {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(steps[i]['continue-on-error']).not.toBe(true);
    }
  });

  it('the deploy job only starts after the gated build job', () => {
    expect(workflow.jobs.deploy.needs).toBe('build');
  });
});

describe('deploy workflow — install hygiene (F2)', () => {
  it('skips the Chromium download: puppeteer is a script dependency, the static build never launches it', () => {
    const install = steps.find((s) => typeof s.run === 'string' && s.run.trim() === 'npm ci');
    expect(String(install.env?.PUPPETEER_SKIP_DOWNLOAD)).toBe('true');
  });

  it('pins a Node version that satisfies package.json engines', () => {
    const setup = steps.find((s) => String(s.uses || '').startsWith('actions/setup-node'));
    const pinned = String(setup.with['node-version']);
    const [wMajor, wMinor] = pinned.split('.').map(Number);
    const [, eMajor, eMinor] = pkg.engines.node.match(/>=\s*(\d+)\.(\d+)/);
    // An unqualified "20" resolves to whatever 20.x is current — that is not a pin.
    expect(Number.isInteger(wMinor), `node-version "${pinned}" must name major.minor`).toBe(true);
    const ok = wMajor > Number(eMajor) || (wMajor === Number(eMajor) && wMinor >= Number(eMinor));
    expect(ok, `node-version ${pinned} must satisfy engines ${pkg.engines.node}`).toBe(true);
  });
});

describe('deploy workflow — jsDelivr purge list (F2, F24)', () => {
  const purge = steps.find((s) => typeof s.run === 'string' && s.run.includes('purge.jsdelivr.net'));
  const purged = purge.run.match(/\b(?:data|docs)\/[\w./-]+\.\w+/g) ?? [];

  it('purges only the schema file the LLM prompt template links to', () => {
    expect(purged).toEqual(['data/schema/rutina.schema.json']);
  });

  it('every purged path exists in the repo', () => {
    for (const rel of purged) expect(fs.existsSync(path.join(ROOT, rel)), rel).toBe(true);
  });
});

describe('orphan data files are gone (F24)', () => {
  it.each(['data/user-weights.json', 'data/gyms.json'])('%s is no longer in the repo', (rel) => {
    expect(fs.existsSync(path.join(ROOT, rel))).toBe(false);
  });
});
