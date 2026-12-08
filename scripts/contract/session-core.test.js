// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { ROOT, read, exists } from './helpers.mjs';
import { buildSessionCore, writeSessionCore } from '../build-contract.js';
import { resolveNextDayIndex as pwaResolveNextDayIndex } from '../../app/src/lib/nextDay.js';
import { exerciseKey as pwaExerciseKey, slugifyExerciseName as pwaSlugify } from '../../app/src/lib/exerciseKey.js';
// The PWA-facing path of the reducer. Whether OQ2's split puts the code in
// sessionReducer.js or leaves it here, this import must keep working (AC6).
import { createSession, sessionReducer as pwaSessionReducer, MAX_NOTES_LENGTH } from '../../app/src/lib/sessionMachine.js';

/**
 * session-core (basic-fit step 0c, watch#P1) — the watch and the backend must
 * apply the SAME next-day rotation, exercise key and session transitions as
 * the PWA. Like contract/rutina-core/, contract/session-core/ is a GENERATED
 * copy (CommonJS, self-contained) of three zero-I/O PWA modules, kept honest by
 * a drift test (AC4) and a parity test (AC5). Tests here are written
 * RED-FIRST: they fail until `npm run build:contract` emits the folder.
 */

const CORE_DIR = path.join(ROOT, 'contract', 'session-core');
const SRC_DIR = path.join(ROOT, 'app', 'src', 'lib');
const req = createRequire(import.meta.url);
const GENERATED_FILES = ['exerciseKey.js', 'index.js', 'nextDay.js', 'sessionReducer.js'];
const FOUR_EXPORTS = ['exerciseKey', 'resolveNextDayIndex', 'sessionReducer', 'slugifyExerciseName'];

const core = () => req(path.join(CORE_DIR, 'index.js'));

/** Source text without comments (block, whole-line and trailing `//`). */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

const DRIFT_HINT = 'contract/session-core is stale — run `npm run build:contract` and commit the result';

describe('buildSessionCore() — the generator (AC1)', () => {
  it('emits the entry point plus one file per source module, and nothing else', () => {
    expect(Object.keys(buildSessionCore()).sort()).toEqual(GENERATED_FILES);
  });

  it('is deterministic', () => {
    expect(buildSessionCore()).toEqual(buildSessionCore());
  });

  it('writeSessionCore() writes exactly those files, and a second run is a no-op diff', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'session-core-'));
    try {
      expect(writeSessionCore(ROOT, out).sort()).toEqual(GENERATED_FILES);
      const first = Object.fromEntries(GENERATED_FILES.map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
      writeSessionCore(ROOT, out);
      const second = Object.fromEntries(GENERATED_FILES.map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
      expect(second).toEqual(first);
      expect(first).toEqual(buildSessionCore());
      expect(fs.readdirSync(out).sort()).toEqual(GENERATED_FILES);
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  });

  it('is wired as the same npm script as rutina-core (no second entry point)', () => {
    expect(JSON.parse(read('package.json')).scripts['build:contract']).toMatch(/build-contract/);
  });
});

describe('the committed copy is not stale (drift test, AC4)', () => {
  it(`the folder holds exactly the generated files — ${DRIFT_HINT}`, () => {
    expect(exists('contract', 'session-core'), DRIFT_HINT).toBe(true);
    expect(fs.readdirSync(CORE_DIR).sort(), DRIFT_HINT).toEqual(GENERATED_FILES);
  });

  it.each(GENERATED_FILES)(`contract/session-core/%s equals the freshly generated content (${DRIFT_HINT})`, (file) => {
    expect(exists('contract', 'session-core', file), DRIFT_HINT).toBe(true);
    expect(fs.readFileSync(path.join(CORE_DIR, file), 'utf8'), DRIFT_HINT).toBe(buildSessionCore()[file]);
  });

  it('touching a source without regenerating changes the output (the drift test would fail)', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'session-core-src-'));
    try {
      const names = ['nextDay.js', 'exerciseKey.js', 'sessionReducer.js'];
      fs.mkdirSync(path.join(root, 'app', 'src', 'lib'), { recursive: true });
      for (const n of names) fs.copyFileSync(path.join(SRC_DIR, n), path.join(root, 'app', 'src', 'lib', n));
      const baseline = buildSessionCore(root);
      expect(baseline).toEqual(buildSessionCore());
      for (const n of names) {
        const p = path.join(root, 'app', 'src', 'lib', n);
        const original = fs.readFileSync(p, 'utf8');
        fs.writeFileSync(p, `${original}\n// touched\n`);
        expect(buildSessionCore(root), `${n} must feed the copy`).not.toEqual(baseline);
        fs.writeFileSync(p, original);
      }
      expect(buildSessionCore(root)).toEqual(baseline);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([
    ['an import', "import { newId } from './uuid.js';\nexport function f() { return 1; }\n", /import/i],
    ['a default export', 'export default function f() { return 1; }\n', /export/i],
    ['a braced export list', 'function f() { return 1; }\nexport { f };\n', /export/i],
    ['a re-export', "export * from './x.js';\n", /export/i],
    ['a require', "const x = require('fs');\nexport function f() { return x; }\n", /require/i],
  ])('fails loudly on %s in a source module (never a silently wrong copy)', (_label, body, message) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'session-core-bad-'));
    try {
      fs.mkdirSync(path.join(root, 'app', 'src', 'lib'), { recursive: true });
      for (const n of ['nextDay.js', 'exerciseKey.js', 'sessionReducer.js']) {
        fs.copyFileSync(path.join(SRC_DIR, n), path.join(root, 'app', 'src', 'lib', n));
      }
      fs.writeFileSync(path.join(root, 'app', 'src', 'lib', 'nextDay.js'), body);
      expect(() => buildSessionCore(root)).toThrow(message);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('the generator uses only fs and path, and adds no dependency (R6)', () => {
  it('scripts/build-contract.js requires nothing beyond fs and path (static scan of its imports)', () => {
    const src = stripComments(read('scripts', 'build-contract.js'));
    const mods = [...src.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)|from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? m[2]);
    expect(mods.length).toBeGreaterThan(0);
    // the generated sibling requires (`./nextDay.js` …) are emitted from string templates, so they show up here too
    for (const m of mods) expect(['fs', 'path', 'node:fs', 'node:path'].includes(m) || /^\.\/[\w-]+\.js$/.test(m), `unexpected import ${m}`).toBe(true);
  });

  it('the runtime dependencies are unchanged', () => {
    expect(Object.keys(JSON.parse(read('package.json')).dependencies).sort()).toEqual(['ajv', 'idb', 'react', 'react-dom', 'react-router-dom']);
  });
});

describe('the PWA sources stay the single source of truth (R1, R3, AC6)', () => {
  it('sessionReducer.js (OQ2 split) is zero-import: no uuid, no createSession, no import statement', () => {
    expect(exists('app', 'src', 'lib', 'sessionReducer.js')).toBe(true);
    const code = stripComments(read('app', 'src', 'lib', 'sessionReducer.js'));
    expect(code).not.toMatch(/^\s*import\s/m);
    expect(code).not.toMatch(/\b(uuid|newId|createSession)\b/);
    expect(code).toMatch(/export function sessionReducer\b/);
  });

  it('sessionMachine.js keeps its public surface: createSession, sessionReducer, MAX_NOTES_LENGTH', () => {
    expect(typeof createSession).toBe('function');
    expect(typeof pwaSessionReducer).toBe('function');
    expect(MAX_NOTES_LENGTH).toBe(200);
  });

  it('the PWA reducer is the very function the generated copy is built from (re-export, not a fork)', async () => {
    const reducerModule = await import('../../app/src/lib/sessionReducer.js');
    expect(reducerModule.sessionReducer).toBe(pwaSessionReducer);
  });
});

describe('the exports are exactly the four of R2 (AC2)', () => {
  it('Object.keys(require(session-core)) is the four names and nothing else', () => {
    expect(Object.keys(core()).sort()).toEqual(FOUR_EXPORTS);
  });

  it('all four are functions', () => {
    for (const name of FOUR_EXPORTS) expect(typeof core()[name], name).toBe('function');
  });

  it('createSession and the id generator never reach the copy (R3)', () => {
    const exported = core();
    expect(exported).not.toHaveProperty('createSession');
    expect(exported).not.toHaveProperty('newId');
    expect(exported).not.toHaveProperty('MAX_NOTES_LENGTH');
  });
});

describe('static scan of the generated files (AC3, R7)', () => {
  const files = () => fs.readdirSync(CORE_DIR).filter((f) => f.endsWith('.js'));

  it('there are generated files to scan', () => {
    expect(files().sort()).toEqual(GENERATED_FILES);
  });

  it.each(GENERATED_FILES)('%s has no import/export statements (CommonJS only)', (file) => {
    const code = stripComments(fs.readFileSync(path.join(CORE_DIR, file), 'utf8'));
    expect(code).not.toMatch(/^\s*(import|export)\b/m);
    expect(code).not.toMatch(/\bimport\s*\(/);
    expect(code).not.toMatch(/\bimport\.meta\b/);
  });

  it.each(GENERATED_FILES)('%s requires only sibling files of the folder', (file) => {
    const code = stripComments(fs.readFileSync(path.join(CORE_DIR, file), 'utf8'));
    const targets = [...code.matchAll(/\brequire\(\s*(['"`])([^'"`]*)\1\s*\)/g)].map((m) => m[2]);
    expect(code.match(/\brequire\s*\(/g) || [], 'every require has a literal target').toHaveLength(targets.length);
    for (const t of targets) {
      expect(t, `require target ${t}`).toMatch(/^\.\/[\w-]+\.js$/);
      expect(fs.existsSync(path.join(CORE_DIR, t)), `${t} sits inside session-core/`).toBe(true);
    }
  });

  it.each(GENERATED_FILES)('%s names no Node built-in, browser global, or id generator', (file) => {
    const code = stripComments(fs.readFileSync(path.join(CORE_DIR, file), 'utf8'));
    for (const forbidden of ['fs', 'path', 'process', 'window', 'document', 'globalThis', 'localStorage', 'indexedDB', 'crypto', 'uuid', 'createSession', 'newId']) {
      expect(code, forbidden).not.toMatch(new RegExp(`\\b${forbidden}\\b`));
    }
  });

  it('the generated modules say they are generated and name the command that regenerates them', () => {
    for (const file of GENERATED_FILES) {
      const head = fs.readFileSync(path.join(CORE_DIR, file), 'utf8').slice(0, 400);
      expect(head, file).toMatch(/generated/i);
      expect(head, file).toContain('npm run build:contract');
    }
  });
});

describe('the copy is loadable from a bare folder, with no host (R7, AC8 proxy)', () => {
  /** Runs the folder in a fresh V8 context: only ECMAScript intrinsics, and a `require` that sees siblings only. */
  function loadInSandbox(dir) {
    const ctx = vm.createContext({});
    const cache = new Map();
    const load = (file) => {
      if (cache.has(file)) return cache.get(file).exports;
      const mod = { exports: {} };
      cache.set(file, mod);
      const src = fs.readFileSync(path.join(dir, file), 'utf8');
      const fn = vm.runInContext(`(function (module, exports, require) {${src}\n})`, ctx, { filename: file });
      fn(mod, mod.exports, (spec) => {
        if (!/^\.\/[\w-]+\.js$/.test(spec)) throw new Error(`sandbox: blocked require ${spec}`);
        return load(spec.slice(2));
      });
      return mod.exports;
    };
    return load('index.js');
  }

  it('loads and runs all four exports with no process, window, or require beyond its own folder', () => {
    const lib = loadInSandbox(CORE_DIR);
    expect(Object.keys(lib).sort()).toEqual(FOUR_EXPORTS);
    expect(lib.resolveNextDayIndex(3, [{ dayIndex: 2, status: 'completed' }])).toBe(0);
    expect(lib.slugifyExerciseName('Elevación Lateral')).toBe('elevacion-lateral');
    expect(lib.exerciseKey({ equipmentId: 'g3-s10', name: 'Prensa' })).toBe('g3-s10::prensa');
    const finished = lib.sessionReducer({ id: 's', status: 'active', exercises: [] }, { type: 'FINISH', now: 'T' });
    expect(JSON.parse(JSON.stringify(finished))).toEqual({ id: 's', status: 'completed', exercises: [], endedAt: 'T' });
  });

  it('survives being copied alone to a folder outside the repo (what a subtree pull delivers)', () => {
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'session-core-vendored-'));
    try {
      for (const f of fs.readdirSync(CORE_DIR)) fs.copyFileSync(path.join(CORE_DIR, f), path.join(dest, f));
      const vendored = createRequire(path.join(dest, 'consumer.js'))('./index.js');
      expect(Object.keys(vendored).sort()).toEqual(FOUR_EXPORTS);
      expect(vendored.exerciseKey({ equipmentId: 'g3-s10', name: 'Prensa de Pecho' })).toBe('g3-s10::prensa-de-pecho');
    } finally {
      fs.rmSync(dest, { recursive: true, force: true });
    }
  });
});

describe('parity: resolveNextDayIndex (AC5)', () => {
  const dayCounts = [-1, 0, 1, 2, 3, 7, 1.5, NaN, null, undefined, '3'];
  const statuses = ['completed', 'active', 'abandoned', undefined];
  const dayIndexes = [-1, 0, 1, 2, 3, 5, 6, 1.5, null, undefined, '1'];
  const rows = [];
  for (const dayIndex of dayIndexes) for (const status of statuses) rows.push({ dayIndex, status });
  rows.push(null, undefined);
  // newest-first histories: empty, single rows, and every ordered pair of rows
  const histories = [[], undefined, null, ...rows.map((r) => [r])];
  for (const a of rows) for (const b of rows) histories.push([a, b]);

  it('matches the PWA on every (dayCount, history) of the swept grid', () => {
    const { resolveNextDayIndex } = core();
    const moved = [];
    for (const dayCount of dayCounts) {
      for (const history of histories) {
        const was = pwaResolveNextDayIndex(dayCount, history);
        const now = resolveNextDayIndex(dayCount, history);
        if (was !== now) moved.push({ dayCount, history, was, now });
      }
    }
    expect(histories.length).toBeGreaterThan(200);
    expect(moved).toEqual([]);
  });

  it('is not vacuously equal: the PWA cases of nextDay.test.js give their known values on the copy', () => {
    const { resolveNextDayIndex } = core();
    expect(resolveNextDayIndex(3, [])).toBe(0); // empty history
    expect(resolveNextDayIndex(3, [{ dayIndex: 0, status: 'active' }])).toBe(0); // no completed
    expect(resolveNextDayIndex(3, [{ dayIndex: 0, status: 'completed' }])).toBe(1);
    expect(resolveNextDayIndex(3, [{ dayIndex: 2, status: 'completed' }])).toBe(0); // wraparound
    expect(resolveNextDayIndex(3, [{ dayIndex: 9, status: 'completed' }])).toBe(0); // stale dayIndex
    expect(resolveNextDayIndex(3, [{ dayIndex: -2, status: 'completed' }])).toBe(0); // negative
    expect(resolveNextDayIndex(0, [{ dayIndex: 0, status: 'completed' }])).toBe(0); // dayCount < 1
    expect(resolveNextDayIndex(3, [{ dayIndex: 9, status: 'completed' }, { dayIndex: 1, status: 'completed' }])).toBe(2); // skips stale, takes next valid
  });
});

describe('parity: exerciseKey and slugifyExerciseName (AC5, R5)', () => {
  /**
   * The same corpus exerciseKey.script.test.js freezes the Latin keys with
   * (the PWA's own data files + the same character sweeps), not hand-typed
   * cases — but here EVERY entry is compared, Latin or not.
   */
  function corpus() {
    const set = new Set();
    for (const item of JSON.parse(read('data', 'equipment.json')).equipment) {
      for (const value of Object.values(item.names || {})) set.add(value);
    }
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          if (typeof value === 'string' && /^(name|label|phaseName|intro|focus)$/.test(key)) set.add(value);
          else walk(value);
        }
      }
    };
    walk(JSON.parse(read('data', 'examples', 'phase1-monday.json')));
    const sweep = [];
    for (let cp = 0x20; cp <= 0x2ff; cp++) sweep.push(String.fromCodePoint(cp));
    for (let cp = 0x1e00; cp <= 0x1eff; cp++) sweep.push(String.fromCodePoint(cp));
    for (const ch of sweep) {
      set.add(ch);
      set.add(`${ch}curl`);
      set.add(`curl${ch}`);
      set.add(`press ${ch} banca`);
    }
    for (const s of [
      'Elevación Lateral', 'elevacion lateral', 'ELEVACIÓN  LATERAL', '  Press de Banca (inclinado)  ', 'Curl 21s — bíceps',
      '', '   ', '!!!', 'Plancha', 'Prensa de Pecho', 'Press de Hombro', 'prensa de pecho',
      'Fußpresse', 'Press inclinado 45º', '1ª serie', 'Łydki', 'Dĳbeen', 'Ø-press', '💪 Press', 'Œuf curl',
      'Жым ад грудзей', 'Планка', 'Развядзенне рук', 'Жым 45', 'Развядзенне 45', 'Bench Жым', 'Bench Прэс',
    ]) set.add(s);
    return [...set];
  }

  it('0 divergences on slugifyExerciseName across the whole corpus', () => {
    const { slugifyExerciseName } = core();
    const all = corpus();
    expect(all.length).toBeGreaterThan(1500);
    const moved = all.filter((n) => slugifyExerciseName(n) !== pwaSlugify(n)).map((n) => ({ n, was: pwaSlugify(n), now: slugifyExerciseName(n) }));
    expect(moved).toEqual([]);
  });

  it('0 divergences on exerciseKey for every corpus name, with and without an equipmentId', () => {
    const { exerciseKey } = core();
    const moved = [];
    for (const name of corpus()) {
      for (const equipmentId of ['g3-s10', '', null, undefined]) {
        const was = pwaExerciseKey({ equipmentId, name });
        const now = exerciseKey({ equipmentId, name });
        if (was !== now) moved.push({ equipmentId, name, was, now });
      }
    }
    expect(moved).toEqual([]);
  });

  it('agrees on malformed input too, and on the documented degenerate forms', () => {
    const { exerciseKey, slugifyExerciseName } = core();
    for (const bad of [undefined, null, 42, {}, [], true]) expect(slugifyExerciseName(bad)).toBe(pwaSlugify(bad));
    expect(exerciseKey()).toBe(pwaExerciseKey());
    expect(exerciseKey({})).toBe(pwaExerciseKey({}));
    expect(exerciseKey()).toBeNull();
    expect(exerciseKey({ equipmentId: 'g3-s10', name: '!!!' })).toBe('g3-s10'); // bare id, no `::`
    expect(exerciseKey({ name: 'Plancha' })).toBe('::plancha'); // bodyweight
    expect(exerciseKey({ equipmentId: 'g3-s10', name: 'Prensa' })).toBe('g3-s10::prensa');
  });
});

describe('parity: sessionReducer (AC5)', () => {
  const T0 = '2026-12-08T10:00:00.000Z';
  const T1 = '2026-12-08T10:05:00.000Z';
  // The PWA's own shipped rutina: real sets/reps/equipment, repeated machines included.
  const example = JSON.parse(read('data', 'examples', 'phase1-monday.json'));
  const firstDay = () => {
    const found = (function find(node) {
      if (Array.isArray(node)) { for (const n of node) { const r = find(n); if (r) return r; } return null; }
      if (node && typeof node === 'object') {
        if (Array.isArray(node.exercises) && node.exercises.length > 1) return node;
        for (const v of Object.values(node)) { const r = find(v); if (r) return r; }
      }
      return null;
    })(example);
    return found;
  };
  const day = firstDay();
  const fresh = () => createSession('Lunes', 0, day.exercises, T0, { rutinaId: 'r1', rutinaName: 'Fase 1', phaseName: 'Base', phaseNumber: 1 });
  const complete = (index, extra = {}) => ({
    type: 'COMPLETE_EXERCISE',
    exerciseIndex: index,
    equipmentId: day.exercises[index]?.equipmentId ?? 'x1',
    name: day.exercises[index]?.name ?? 'Extra',
    weightUsed: 42.5,
    difficulty: 'hard',
    now: T1,
    ...extra,
  });

  const actions = () => {
    const long = 'x'.repeat(MAX_NOTES_LENGTH + 50);
    return [
      ['complete, no notes', complete(0)],
      ['complete, plain note', complete(0, { notes: 'agarre largo' })],
      ['complete, padded note is trimmed', complete(0, { notes: '   agarre largo   ' })],
      ['complete, over-long note is cut to the max', complete(0, { notes: long })],
      ['complete, whitespace-only note is dropped', complete(0, { notes: '   \n ' })],
      ['complete, empty note stores none', complete(0, { notes: '' })],
      ['complete, non-string note is dropped', complete(0, { notes: 42 })],
      ['complete, second card', complete(1, { notes: 'ok' })],
      ['complete, index beyond the list pads the record', complete(day.exercises.length + 1)],
      ['complete, negative index is a no-op', complete(-1)],
      ['undo', { type: 'UNDO_EXERCISE', exerciseIndex: 0 }],
      ['undo, beyond the list', { type: 'UNDO_EXERCISE', exerciseIndex: day.exercises.length + 2 }],
      ['finish', { type: 'FINISH', now: T1 }],
      ['abandon', { type: 'ABANDON', now: T1 }],
      ['resume', { type: 'RESUME', session: { id: 'persisted', status: 'active', exercises: [] } }],
      ['unknown action is a no-op', { type: 'NOPE' }],
    ];
  };

  it('every action gives a deep-equal result on the copy and the PWA, from a fresh session', () => {
    const { sessionReducer } = core();
    for (const [label, action] of actions()) {
      const session = fresh();
      expect(sessionReducer(session, action), label).toEqual(pwaSessionReducer(session, action));
    }
  });

  it('every action gives a deep-equal result on a session that already carries notes (undo/overwrite/removal paths)', () => {
    const { sessionReducer } = core();
    const noted = pwaSessionReducer(fresh(), complete(0, { notes: 'primera vez' }));
    const withNote = () => structuredClone(noted); // same id on both sides: createSession mints a random one
    for (const [label, action] of actions()) {
      expect(sessionReducer(withNote(), action), label).toEqual(pwaSessionReducer(withNote(), action));
    }
  });

  it('a long chain of transitions stays in lockstep', () => {
    const { sessionReducer } = core();
    const chain = [
      complete(0, { notes: 'a' }), complete(1), { type: 'UNDO_EXERCISE', exerciseIndex: 0 }, complete(0, { notes: '' }),
      complete(day.exercises.length), { type: 'FINISH', now: T1 }, { type: 'ABANDON', now: T1 },
    ];
    let a = fresh();
    let b = a;
    for (const action of chain) {
      a = pwaSessionReducer(a, action);
      b = sessionReducer(b, action);
      expect(b).toEqual(a);
    }
  });

  it('notes: kept trimmed up to the max, removed by an empty completion, kept by undo', () => {
    const { sessionReducer } = core();
    const noted = sessionReducer(fresh(), complete(0, { notes: `  ${'x'.repeat(MAX_NOTES_LENGTH + 50)}  ` }));
    expect(noted.exercises[0].notes).toHaveLength(MAX_NOTES_LENGTH);
    expect(sessionReducer(noted, { type: 'UNDO_EXERCISE', exerciseIndex: 0 }).exercises[0].notes).toHaveLength(MAX_NOTES_LENGTH);
    expect(sessionReducer(noted, complete(0, { notes: '  ' })).exercises[0]).not.toHaveProperty('notes');
    expect(sessionReducer(fresh(), complete(0)).exercises[0]).not.toHaveProperty('notes');
  });

  it('never mutates its input session (or the action), on any action', () => {
    const { sessionReducer } = core();
    const base = fresh();
    const noted = pwaSessionReducer(base, complete(0, { notes: 'keep me' }));
    for (const start of [base, noted]) {
      for (const [label, action] of actions()) {
        const sessionBefore = structuredClone(start);
        const actionBefore = structuredClone(action);
        sessionReducer(start, action);
        expect(start, `${label}: session`).toEqual(sessionBefore);
        expect(action, `${label}: action`).toEqual(actionBefore);
      }
    }
  });

  it('RESUME returns the persisted record itself (round-trips unchanged)', () => {
    const { sessionReducer } = core();
    const persisted = { id: 'persisted', status: 'active', exercises: [] };
    expect(sessionReducer(fresh(), { type: 'RESUME', session: persisted })).toBe(persisted);
  });
});
