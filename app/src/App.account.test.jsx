import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App.jsx';
import { copy } from './test-utils/copy.js';
import { UI_LANG_KEY } from './lib/uiLangStorage.js';

/**
 * account-and-devices-ui AC6/AC7 (tech-plan §5) — the route and the Settings row
 * exist ONLY with a remote backend. Complements App.backend.test.jsx (the
 * no-backend half). A signed-out visit makes no account request: the only call
 * the feature makes before the user acts is the stale-date refresh, and that
 * needs a stored session.
 */

vi.mock('./lib/db.js', () => ({
  getActiveRutina: vi.fn(),
  getActiveSession: vi.fn().mockResolvedValue(null),
  listSessions: vi.fn().mockResolvedValue([]),
  listRutinas: vi.fn().mockResolvedValue([]),
  saveRutinaEntry: vi.fn(),
  activateRutina: vi.fn(),
}));
vi.mock('./lib/onboardingStorage.js', () => ({
  hasSeenOnboarding: vi.fn(),
  markOnboardingSeen: vi.fn(),
}));
vi.mock('./screens/HomeScreen.jsx', () => ({ HomeScreen: () => <div>Home stub</div> }));

import { getActiveRutina, getActiveSession, listSessions } from './lib/db.js';
import { hasSeenOnboarding } from './lib/onboardingStorage.js';

const accountRequests = (fetchSpy) =>
  fetchSpy.mock.calls.map(([url]) => new URL(String(url)).pathname).filter((p) => /^\/v1\/(account|devices|sync)/.test(p));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  // The clear above also wipes test-setup's `es` pin (jsdom would resolve `en`).
  localStorage.setItem(UI_LANG_KEY, 'es');
  window.location.hash = '';
  getActiveSession.mockResolvedValue(null);
  listSessions.mockResolvedValue([]);
  getActiveRutina.mockResolvedValue(null);
  hasSeenOnboarding.mockReturnValue(true);
  vi.stubEnv('VITE_BACKEND_URL', 'https://api.example.com');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('App with a remote backend configured', () => {
  it('Settings shows the Cuenta row (signed out → "Iniciar sesión") and tapping it opens /account on the email step, with no account request', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no server in this test')));
    vi.stubGlobal('fetch', fetchSpy);
    const user = userEvent.setup();
    window.location.hash = '#/settings';
    render(<App />);

    const row = await screen.findByRole('button', { name: new RegExp(copy('settings.account.title')) }, { timeout: 5000 });
    expect(row).toHaveTextContent(copy('settings.account.signedOut'));
    await user.click(row);

    expect(await screen.findByRole('heading', { level: 1, name: copy('account.title') }, { timeout: 5000 })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/account');
    expect(screen.getByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(accountRequests(fetchSpy)).toEqual([]);
  });

  it('#/account is reachable directly (no redirect to Settings)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no server in this test'))));
    window.location.hash = '#/account';
    render(<App />);
    expect(await screen.findByLabelText(copy('account.email.label'), {}, { timeout: 5000 })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/account');
  });
});
