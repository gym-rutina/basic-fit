import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { MemoryRouter } from '../test-utils/router.jsx';
import { HomeScreen } from './HomeScreen.jsx';
import { INVITE_KEY } from '../lib/inviteStorage.js';
import * as db from '../lib/db.js';

vi.mock('../lib/db.js');

/**
 * session-discard-and-history-delete — spec.md § C (AC10–AC13) and AC25.
 *
 * The reported bug: Inicio's first paint always offered "Empezar
 * entrenamiento" because `activeSession` started as null and was only filled
 * by an async IndexedDB read (HomeScreen.jsx:14,22). Tapping during that
 * window created a SECOND active session (HomeScreen.jsx:54-64).
 *
 * The fix moves active-session ownership up to the shell (tech-plan.md
 * Decision 3), so HomeScreen now receives it as props and can no longer paint
 * a start CTA before the answer is known:
 *
 *   activeSessionStatus  'loading' | 'ready' | 'error'
 *   activeSession        Session | null
 *   onRetryActiveSession () => void
 */

// Labels deliberately do NOT match Spanish weekday names, so resolveTodayDay()
// falls through to its completedIndexes branch — which is what AC25 exercises.
// `id` added by multi-rutina-library (§3 surgery): the AC18 rotation filter is
// strict rutinaId === rutina.id, so the active fixture carries an id and every
// session fixture that should drive rotation carries the matching rutinaId
// (unattributed fixtures are inert by design under the filter).
const RUTINA = {
  id: 'r-home',
  schemaVersion: 1,
  program: { name: 'Fuerza', phaseName: 'Fase 1', phaseNumber: 1, durationWeeks: 4 },
  days: [
    { label: 'Día 1', intro: 'Pecho y tríceps', exercises: [{ equipmentId: 'g3-s10', name: 'Prensa' }] },
    { label: 'Día 2', intro: 'Espalda', exercises: [{ equipmentId: 'g3-s20', name: 'Remo' }] },
    { label: 'Día 3', intro: 'Pierna', exercises: [{ equipmentId: 'g3-s30', name: 'Sentadilla' }] },
  ],
};

const ACTIVE_SESSION = {
  id: 'sess-active',
  dayLabel: 'Día 1',
  dayIndex: 0,
  status: 'active',
  startedAt: '2026-08-03T09:00:00.000Z',
  endedAt: null,
  exercises: [
    { equipmentId: 'g3-s10', name: 'Prensa', weightUsed: 40, difficulty: 'normal', completedAt: '2026-08-03T09:10:00.000Z' },
    { equipmentId: 'g3-s20', name: 'Remo', weightUsed: null, difficulty: null, completedAt: null },
    { equipmentId: 'g3-s30', name: 'Sentadilla', weightUsed: null, difficulty: null, completedAt: null },
  ],
};

function renderHome(props = {}) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={
            <HomeScreen
              rutina={RUTINA}
              loadError={false}
              onGoImport={vi.fn()}
              activeSessionStatus="ready"
              activeSession={null}
              onRetryActiveSession={vi.fn()}
              {...props}
            />
          }
        />
        <Route path="/session" element={<div>SESSION SCREEN</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  db.listSessions.mockResolvedValue([]);
  db.getActiveSession.mockResolvedValue(null);
  db.saveSession.mockResolvedValue(undefined);
});

describe('HomeScreen — active session accuracy (AC10–AC13)', () => {
  it('renders no start CTA while the active-session lookup is in flight (AC10)', () => {
    renderHome({ activeSessionStatus: 'loading', activeSession: null });

    // No paint, at any point in the load, may offer "start".
    expect(screen.queryByText(/empezar entrenamiento/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/reanudar entrenamiento/i)).not.toBeInTheDocument();
  });

  it('marks the loading card as busy without fake text (AC10)', () => {
    const { container } = renderHome({ activeSessionStatus: 'loading', activeSession: null });
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
  });

  it('describes the active session, not resolveTodayDay (AC12)', async () => {
    // resolveTodayDay() would propose "Día 1" here too, so the fixture makes
    // the active session a DIFFERENT day to prove where the label comes from.
    const onDay2 = { ...ACTIVE_SESSION, dayLabel: 'Día 2', dayIndex: 1 };
    renderHome({ activeSession: onDay2 });

    expect(await screen.findByText('Día 2')).toBeInTheDocument();
    expect(screen.getByText(/reanudar entrenamiento/i)).toBeInTheDocument();
    expect(screen.queryByText(/empezar entrenamiento/i)).not.toBeInTheDocument();
  });

  it('shows the active session progress as X / Y completados (AC12)', async () => {
    renderHome({ activeSession: ACTIVE_SESSION });
    expect(await screen.findByText(/1\s*\/\s*3 completados/i)).toBeInTheDocument();
  });

  it('resuming navigates to /session (AC12)', async () => {
    const user = userEvent.setup();
    renderHome({ activeSession: ACTIVE_SESSION });

    await user.click(await screen.findByRole('button', { name: /reanudar entrenamiento/i }));

    expect(await screen.findByText('SESSION SCREEN')).toBeInTheDocument();
    expect(db.saveSession).not.toHaveBeenCalled();
  });

  it('re-checks for an active session before creating one (AC11)', async () => {
    // The render-level guard is racy on its own: props can still say "no
    // active session" at the moment of the tap. This is the data-integrity
    // backstop — the start path must re-read and resume instead of creating.
    db.getActiveSession.mockResolvedValue(ACTIVE_SESSION);
    const user = userEvent.setup();
    renderHome({ activeSessionStatus: 'ready', activeSession: null });

    await user.click(await screen.findByRole('button', { name: /empezar entrenamiento/i }));

    await waitFor(() => expect(screen.getByText('SESSION SCREEN')).toBeInTheDocument());
    expect(db.saveSession).not.toHaveBeenCalled();
  });

  it('creates exactly one session when none is active (AC11)', async () => {
    const user = userEvent.setup();
    renderHome({ activeSessionStatus: 'ready', activeSession: null });

    await user.click(await screen.findByRole('button', { name: /empezar entrenamiento/i }));

    await waitFor(() => expect(db.saveSession).toHaveBeenCalledTimes(1));
    expect(db.saveSession.mock.calls[0][0]).toMatchObject({ status: 'active' });
  });

  it('surfaces a failed active-session read instead of showing start (AC13)', () => {
    renderHome({ activeSessionStatus: 'error', activeSession: null });

    expect(screen.getByText(/no se pudo comprobar si tienes un entrenamiento en curso/i)).toBeInTheDocument();
    expect(screen.queryByText(/empezar entrenamiento/i)).not.toBeInTheDocument();
  });

  it('offers a retry that re-runs the active-session read (AC13)', async () => {
    const onRetryActiveSession = vi.fn();
    const user = userEvent.setup();
    renderHome({ activeSessionStatus: 'error', activeSession: null, onRetryActiveSession });

    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(onRetryActiveSession).toHaveBeenCalledTimes(1);
  });

  it('keeps the corrupt-rutina full-screen error as it is today (AC24)', () => {
    renderHome({ loadError: true });
    expect(screen.getByText(/no se pudo leer tu rutina guardada/i)).toBeInTheDocument();
  });
});

describe('HomeScreen — day proposal after deletion (AC25)', () => {
  it('recomputes the proposed day from the surviving sessions (AC25)', async () => {
    // Day 1 completed → Inicio proposes Día 2.
    db.listSessions.mockResolvedValue([
      {
        id: 'a',
        dayLabel: 'Día 1',
        dayIndex: 0,
        status: 'completed',
        startedAt: '2026-08-01T09:00:00.000Z',
        endedAt: '2026-08-01T10:00:00.000Z',
        rutinaId: 'r-home', // §3 surgery — matches RUTINA.id so the AC18 filter lets it drive rotation
        exercises: [],
      },
    ]);
    renderHome();

    expect(await screen.findByText('Día 2')).toBeInTheDocument();
  });

  it('falls back to the earliest uncompleted day once its session is deleted (AC25)', async () => {
    // Same screen, but the Día 1 session no longer exists — the proposal must
    // move back to Día 1. This is intended behaviour, not a defect, but it
    // must be a CORRECT recomputation rather than a stale one.
    db.listSessions.mockResolvedValue([]);
    renderHome();

    expect(await screen.findByText('Día 1')).toBeInTheDocument();
  });
});

/**
 * home-next-workout-and-picker — spec.md § A–C, ux-design.md D1–D8.
 *
 * The reported bug: after one full cycle through the program, Inicio kept
 * proposing Día 1 forever (today.js's "first day never completed" fallback).
 * The fix: rotation from the most recently COMPLETED session, plus an inline
 * day-picker disclosure and a 2-card recent-sessions list.
 *
 * Status notes per test group:
 * - Rotation tests asserting FINAL behaviour are RED until Cmok swaps in
 *   nextDay.js (the weekday-matching "Hoy" path still exists today, and the
 *   fallback math differs). The AC25 block above keeps passing throughout.
 * - Picker / recent-list tests assert the approved UI copy ("Elegir",
 *   "Últimas sesiones") — RED until Cmok lands component + i18n
 *   keys together (t() falls back to the key string, so half-landed states
 *   fail at the right assertion, not with undefined renders).
 */

const TWO_RECENT = [
  {
    id: 'sess-b',
    dayLabel: 'Full B',
    dayIndex: 1,
    status: 'completed',
    startedAt: '2026-08-20T09:00:00.000Z',
    endedAt: '2026-08-20T10:00:00.000Z',
    exercises: [
      { equipmentId: 'g3-s20', name: 'Remo', weightUsed: 30, difficulty: 'normal', completedAt: '2026-08-20T09:30:00.000Z' },
      { equipmentId: 'g3-s30', name: 'Sentadilla', weightUsed: null, difficulty: null, completedAt: null },
    ],
  },
  {
    id: 'sess-a',
    dayLabel: 'Full A',
    dayIndex: 0,
    status: 'abandoned',
    startedAt: '2026-08-18T09:00:00.000Z',
    endedAt: '2026-08-18T09:20:00.000Z',
    exercises: [
      { equipmentId: 'g3-s10', name: 'Prensa', weightUsed: null, difficulty: null, completedAt: null },
      { equipmentId: 'g3-s20', name: 'Remo', weightUsed: null, difficulty: null, completedAt: null },
    ],
  },
];

describe('HomeScreen — next-day rotation (home-next-workout-and-picker §A)', () => {
  it('proposes Día 3 right after Día 2 completes, mid-program (AC1)', async () => {
    db.listSessions.mockResolvedValue([
      { id: 'x', dayLabel: 'Día 2', dayIndex: 1, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
      { id: 'y', dayLabel: 'Día 1', dayIndex: 0, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
    ]);
    renderHome();

    expect(await screen.findByText('Día 3')).toBeInTheDocument();
  });

  it('wraps to Día 1 after completing the last day — on the Nth pass too (AC5)', async () => {
    db.listSessions.mockResolvedValue([
      { id: 'c', dayLabel: 'Día 3', dayIndex: 2, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
      { id: 'b', dayLabel: 'Día 2', dayIndex: 1, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
      { id: 'a', dayLabel: 'Día 1', dayIndex: 0, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
    ]);
    renderHome();

    // The proposal card shows Día 1 as NEXT, not as a calendar-"today" claim.
    const heading = await screen.findByText('Día 1');
    expect(heading).toBeInTheDocument();
    expect(screen.getByText(/próximo/i)).toBeInTheDocument();
  });

  it('re-proposes an abandoned day instead of advancing past it (AC6)', async () => {
    // Discriminating fixture: one full cycle exists (every index completed at
    // some point), THEN the user started Día 2 and abandoned it. Old
    // "first-never-completed" semantics collapse to Día 1 here; rotation must
    // continue FROM the last completion (Día 1) → propose Día 2 again.
    // The abandoned session's label is deliberately unique ("Full Z") so the
    // assertion cannot collide with the last-session card below the proposal.
    db.listSessions.mockResolvedValue([
      { id: 'z', dayLabel: 'Full Z', dayIndex: 1, status: 'abandoned', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
      { id: 'y', dayLabel: 'Día 1', dayIndex: 0, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
      { id: 'x', dayLabel: 'Día 3', dayIndex: 2, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
      { id: 'w', dayLabel: 'Día 2', dayIndex: 1, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
      { id: 'v', dayLabel: 'Día 1', dayIndex: 0, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
    ]);
    renderHome();

    const proposal = await screen.findByText('Día 2');
    expect(proposal).toBeInTheDocument();
    // No negative "Día 1" assertion here on purpose: post-build, this
    // fixture's completed 'Día 1' sessions legitimately render in the
    // recent-sessions list below the proposal card (Bagnik gate A2).
  });

  it('never claims "Hoy" — weekday-named days are proposed by rotation alone (AC3, AC4)', async () => {
    // Pin the clock to a WEDNESDAY so this discriminates on every run date,
    // not just when CI happens to land midweek: the OLD resolver matched the
    // 'Miércoles' label against the real weekday and showed the eyebrow
    // "Hoy"; the new contract shows "Próximo" no matter what the calendar says.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.setSystemTime(new Date('2026-07-15T09:00:00')); // a Wednesday
      const weekdayRutina = {
        ...RUTINA,
        days: [{ label: 'Miércoles', intro: 'Empuje', exercises: [{ equipmentId: 'g3-s10', name: 'Prensa' }] }],
      };
      db.listSessions.mockResolvedValue([]);
      renderHome({ rutina: weekdayRutina });

      await waitFor(() => expect(screen.getByText('Miércoles')).toBeInTheDocument());
      expect(screen.queryByText(/^hoy$/i)).not.toBeInTheDocument();
      expect(screen.getByText(/próximo/i)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('HomeScreen — day picker (home-next-workout-and-picker §B)', () => {
  it('renders the collapsed toggle below the start CTA when there are ≥2 days (AC8)', async () => {
    renderHome();

    const toggle = await screen.findByRole('button', { name: /^elegir$/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('hides the toggle for a single-day rutina (AC8 amendment, UAT-approved)', async () => {
    const singleDay = {
      ...RUTINA,
      days: [{ label: 'Full Body', intro: 'Todo', exercises: [{ equipmentId: 'g3-s10', name: 'Prensa' }] }],
    };
    renderHome({ rutina: singleDay });

    expect(await screen.findByText('Full Body')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^elegir$/i })).not.toBeInTheDocument();
  });

  it('does not render the picker while the active-session read is in flight or failed (AC13)', () => {
    const loading = renderHome({ activeSessionStatus: 'loading' });
    expect(screen.queryByRole('button', { name: /^elegir$/i })).not.toBeInTheDocument();
    loading.unmount();

    // The error branch gets its own mount — a picker leaking into either
    // pre-ready state must fail one of these two assertions.
    renderHome({ activeSessionStatus: 'error' });
    expect(screen.queryByRole('button', { name: /^elegir$/i })).not.toBeInTheDocument();
  });

  it('expands into all program days in order with exercise counts, and collapses on a second tap (AC9)', async () => {
    const user = userEvent.setup();
    renderHome();

    const toggle = () => screen.getByRole('button', { name: /^elegir$/i });
    await user.click(await screen.findByRole('button', { name: /^elegir$/i }));

    // Row accessible names must carry the count copy (es '{n} ej.'; each
    // RUTINA fixture day has exactly 1 exercise) — a row built without
    // t('program.exerciseAbbrev') fails these regexes.
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /día 1 — pecho y tríceps\s*1 ej\./i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /día 2 — espalda\s*1 ej\./i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /día 3 — pierna\s*1 ej\./i })).toBeInTheDocument();

    // Second tap collapses: aria-expanded flips back and the rows unmount —
    // a latch-open toggle cannot satisfy this pair.
    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /día 1 — pecho y tríceps/i })).not.toBeInTheDocument();
  });

  it('marks exactly the auto-proposed row as Próximo inside the list (AC12)', async () => {
    db.listSessions.mockResolvedValue([
      { id: 'x', dayLabel: 'Día 2', dayIndex: 1, status: 'completed', startedAt: '', endedAt: '', rutinaId: 'r-home', exercises: [] },
    ]);
    const user = userEvent.setup();
    renderHome();

    await user.click(await screen.findByRole('button', { name: /^elegir$/i }));

    // Proposal = Día 3 → only that row's accessible name carries ", Próximo".
    expect(screen.getByRole('button', { name: /día 3.*próximo/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /día 1.*próximo/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /día 2.*próximo/i })).not.toBeInTheDocument();
  });

  it('starts a session for the PICKED day immediately (AC10)', async () => {
    // Empty history → the auto-proposal is Día 1 (bootstrap index 0), so the
    // Día-1 row cannot discriminate parameterization — clicking it would look
    // identical to handleStart(proposedIndex). Clicking DÍA 3 proves the row
    // passes ITS OWN index through: dayIndex 2, not the proposed 0.
    const user = userEvent.setup();
    renderHome();

    await user.click(await screen.findByRole('button', { name: /^elegir$/i }));
    await user.click(screen.getByRole('button', { name: /^día 3/i }));

    await waitFor(() => expect(db.saveSession).toHaveBeenCalledTimes(1));
    expect(db.saveSession.mock.calls[0][0]).toMatchObject({ status: 'active', dayIndex: 2, dayLabel: 'Día 3' });
    expect(await screen.findByText('SESSION SCREEN')).toBeInTheDocument();
  });

  it('re-checks for an active session before creating from the picker (AC10, AC11 backstop)', async () => {
    db.getActiveSession.mockResolvedValue(ACTIVE_SESSION);
    const user = userEvent.setup();
    renderHome();

    await user.click(await screen.findByRole('button', { name: /^elegir$/i }));
    await user.click(screen.getByRole('button', { name: /^día 3/i }));

    await waitFor(() => expect(screen.getByText('SESSION SCREEN')).toBeInTheDocument());
    expect(db.saveSession).not.toHaveBeenCalled();
  });

  it('disables every picker row while a start is in flight (AC14)', async () => {
    db.saveSession.mockImplementation(() => new Promise(() => {})); // never resolves
    const user = userEvent.setup();
    renderHome();

    await user.click(await screen.findByRole('button', { name: /^elegir$/i }));
    await user.click(screen.getByRole('button', { name: /^día 1/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /^día 2/i })).toBeDisabled());
    expect(screen.getByRole('button', { name: /^día 1/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^día 3/i })).toBeDisabled();
  });
});

describe('HomeScreen — recent sessions list (home-next-workout-and-picker §C)', () => {
  it('shows up to the 2 newest non-active sessions under a plural heading (AC15, AC17)', async () => {
    db.listSessions.mockResolvedValue(TWO_RECENT);
    renderHome();

    expect(await screen.findByText(/últimas sesiones/i)).toBeInTheDocument();
    expect(screen.getByText('Full B')).toBeInTheDocument();
    expect(screen.getByText('Full A')).toBeInTheDocument();
  });

  it('excludes the active session from the recent list (AC15)', async () => {
    db.listSessions.mockResolvedValue([
      ...TWO_RECENT,
      { id: 'live', dayLabel: 'Full Live', dayIndex: 2, status: 'active', startedAt: '', endedAt: null, exercises: [] },
    ]);
    renderHome();

    await screen.findByText(/últimas sesiones/i);
    expect(screen.queryByText('Full Live')).not.toBeInTheDocument();
  });

  it('renders nothing when history is empty (AC15 zero case)', async () => {
    db.listSessions.mockResolvedValue([]);
    renderHome();

    await screen.findByRole('button', { name: /empezar entrenamiento/i });
    expect(screen.queryByText(/últimas sesiones|última sesión/i)).not.toBeInTheDocument();
  });

  it('keeps the abandoned suffix on non-completed cards (AC16, existing semantics)', async () => {
    db.listSessions.mockResolvedValue([TWO_RECENT[1]]);
    renderHome();

    expect(await screen.findByText(/sin terminar/i)).toBeInTheDocument();
  });
});

/**
 * club-invite-link — S2, the Inicio "Acceso" button (spec.md AC8–AC13).
 *
 * Architecture contract (tech-plan.md D-C/D): the control is a plain anchor
 * (`<Button href>` renders `<a>`, Button.jsx:37) with target="_blank" and
 * rel="noopener noreferrer", and NO click handler at all. AC11/AC13 hold by
 * construction — the browser hands off externally and React never hears about
 * it. The storage value is ALSO re-validated at open time (D-C): a `javascript:`
 * value that reached localStorage by any path other than our save flow must
 * never become an href.
 *
 * RED until Cmok lands the HomeScreen conditional + i18n keys together.
 */

describe('HomeScreen — club access button (club-invite-link)', () => {
  const INVITE = 'https://invite.basic-fit.com/xKb92a1c';

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders nothing — no placeholder, no reserved gap — when no URL is stored (AC8/D4)', async () => {
    renderHome();

    await screen.findByRole('button', { name: /empezar entrenamiento/i });
    expect(screen.queryByRole('link', { name: /^acceso$/i })).not.toBeInTheDocument();
  });

  it('shows an Acceso link with the stored URL when one is saved (AC9)', async () => {
    localStorage.setItem(INVITE_KEY, INVITE);
    renderHome();

    const acceso = await screen.findByRole('link', { name: /^acceso$/i });
    expect(acceso).toHaveAttribute('href', INVITE);
  });

  it('opens externally with noopener noreferrer and no app-side handler (AC11, AC12, AC13)', async () => {
    localStorage.setItem(INVITE_KEY, INVITE);
    const user = userEvent.setup();
    renderHome();

    const acceso = await screen.findByRole('link', { name: /^acceso$/i });
    expect(acceso).toHaveAttribute('target', '_blank');
    expect(acceso.getAttribute('rel')).toContain('noopener');
    expect(acceso.getAttribute('rel')).toContain('noreferrer');

    // The whole interaction is the browser's job: tapping it must not touch
    // the session store or navigate in-app. jsdom cannot follow target=_blank,
    // which is exactly why the assertions below can hold for ANY click.
    await user.click(acceso);
    expect(db.saveSession).not.toHaveBeenCalled();
    expect(db.getActiveSession).not.toHaveBeenCalled();
  });

  it('appears on the active-session branch too — gate access survives an unfinished workout (frame F)', async () => {
    localStorage.setItem(INVITE_KEY, INVITE);
    renderHome({ activeSession: ACTIVE_SESSION });

    const acceso = await screen.findByRole('link', { name: /^acceso$/i });
    expect(acceso).toHaveAttribute('href', INVITE);
  });

  it('refuses to render a TAMPERED unsafe value — open-time re-validation (D-C, AC4 spirit)', () => {
    // Planted directly into storage, bypassing the settings flow entirely:
    // the save-time allowlist never saw this string. The open-time choke is
    // what keeps it from becoming script execution in the app's origin.
    localStorage.setItem(INVITE_KEY, 'javascript:alert(document.cookie)');
    renderHome({ activeSessionStatus: 'ready', activeSession: null });

    expect(screen.queryByRole('link', { name: /^acceso$/i })).not.toBeInTheDocument();
  });
});


/**
 * club-invite-amendments — A2 (pinned placement) + A3 (qr-code icon).
 * The button moves from inline grid row to a fixed wrapper attached above the
 * tab bar; root padding compensates so ÚLTIMAS SESIONES is never covered.
 * RED until Cmok lands the wrapper + icon registry entry.
 */
describe('HomeScreen — club access button, pinned placement (club-invite-amendments)', () => {
  const INVITE = 'https://invite.basic-fit.com/xKb92a1c';

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(INVITE_KEY, INVITE);
    db.listSessions.mockResolvedValue([]);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders the Acceso link inside a FIXED wrapper attached above the tab bar (AC-A5)', async () => {
    const { container } = renderHome();

    const acceso = await screen.findByRole('link', { name: /^acceso$/i });
    const wrapper = acceso.closest('[data-club-access-pinned]');
    expect(wrapper).not.toBeNull();
    expect(wrapper.style.position).toBe('fixed');
    expect(wrapper.style.bottom).toContain('90px');
    expect(parseInt(wrapper.style.zIndex, 10)).toBeLessThan(200); // below the tab bar's z 200
    // Root clearance grows so the pinned layer never permanently covers recents.
    expect(container.firstChild.style.paddingBottom).not.toBe('90px');
  });

  it('carries a decorative qr-code icon while the accessible name stays exactly "Acceso" (AC-A7)', async () => {
    renderHome();

    const acceso = await screen.findByRole('link', { name: /^acceso$/i });
    const svg = acceso.querySelector('svg');
    expect(svg).not.toBeNull();
    // Exact-name assertion already proves the icon contributes nothing to it;
    // decorative-ness is explicit:
    const iconHolder = svg.closest('[aria-hidden="true"]') || svg;
    expect(iconHolder.getAttribute('aria-hidden')).toBe('true');
  });

  it('unset keeps structural absence AND the original 90px clearance (AC-A6)', async () => {
    localStorage.removeItem(INVITE_KEY);
    const { container } = renderHome();

    await screen.findByRole('button', { name: /empezar entrenamiento/i });

    expect(screen.queryByRole('link', { name: /^acceso$/i })).not.toBeInTheDocument();
    expect(container.querySelector('[data-club-access-pinned]')).toBeNull();
    // No pinned layer ⇒ no compensation: root keeps today's exact clearance.
    expect(container.firstChild.style.paddingBottom).toBe('90px');
  });
});

/**
 * multi-rutina-library AC18/C1 — rotation considers ONLY the active rutina's
 * sessions. HomeScreen receives rutina (now carrying .id) and filters
 * pastSessions by strict rutinaId equality before resolving the proposal;
 * nextDay.js stays pure and untouched. RED until Cmok adds the call-site
 * filter.
 */
describe('HomeScreen — cross-rutina rotation guard (multi-rutina-library AC18)', () => {
  const RUTINA_A = {
    id: 'r-a',
    schemaVersion: 1,
    program: { name: 'Fase 2', phaseName: 'Fase 2', phaseNumber: 2, durationWeeks: 6 },
    days: [
      { label: 'Día A1', intro: '', exercises: [{ equipmentId: 'g3-s10', name: 'Prensa' }] },
      { label: 'Día A2', intro: '', exercises: [{ equipmentId: 'g3-s20', name: 'Remo' }] },
    ],
  };

  it('a completed day-0 of ANOTHER rutina never marks this rutina\'s day 0 as done', async () => {
    db.listSessions.mockResolvedValue([
      { id: 'x', dayLabel: 'Día B1', dayIndex: 0, status: 'completed', startedAt: '2026-02-01T09:00:00Z', endedAt: '', rutinaId: 'r-b', exercises: [] },
    ]);
    renderHome({ rutina: RUTINA_A });

    // Settle on the POST-read state first (the recent-list row proves the
    // history landed) — asserting earlier catches the pre-load flash of
    // Día A1 and passes vacuously even over the bug.
    await screen.findByText('Día B1');

    // Strict filter ⇒ Fase-2's day 0 is still uncompleted ⇒ STILL proposed.
    expect(screen.queryByText('Día A1')).toBeInTheDocument();
    expect(screen.queryByText('Día A2')).not.toBeInTheDocument();
  });

  it('same-rutina completed sessions DO advance the rotation (filter is not over-broad)', async () => {
    db.listSessions.mockResolvedValue([
      { id: 'y', dayLabel: 'Día A1', dayIndex: 0, status: 'completed', startedAt: '2026-03-01T09:00:00Z', endedAt: '', rutinaId: 'r-a', exercises: [] },
    ]);
    renderHome({ rutina: RUTINA_A });

    // Settle post-read, then require the ADVANCED proposal.
    await screen.findAllByText('Día A1'); // recent row + (pre-rotation) proposal
    expect(await screen.findByText('Día A2')).toBeInTheDocument();
  });
});
