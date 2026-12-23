import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocalBackend } from '../lib/backend/LocalBackend.js';
import { renderWithBackend, pathnameNow } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, backendError, DAY, HOUR, EMAIL } from '../test-utils/fakeBackend.js';
import { copy, fmtDate } from '../test-utils/copy.js';

/**
 * account-and-devices-ui AC6 / AC7 / AC39 (tech-plan §5) — the Settings "Cuenta"
 * row: absent with no backend, signed-out / signed-in / pending subtitles with a
 * remote one, and the ONE stale-date refresh (the only request Settings ever
 * makes, and only with a stored session whose date is stale). Only `Date` is
 * faked, so the 24 h margin is exact and DOM waits still run on real timers.
 */

const NOW = Date.parse('2026-12-21T12:00:00.000Z');
const at = (ms) => new Date(NOW + ms).toISOString();

const rowButton = () => screen.getByRole('button', { name: new RegExp(copy('settings.account.title')) });
const renderSettings = (client) => renderWithBackend({ client, entries: ['/settings'] });
const settle = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Settings, no backend (AC6)', () => {
  it('renders no account row', () => {
    renderSettings(new LocalBackend());
    expect(screen.getByRole('heading', { level: 1, name: copy('settings.title') })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(copy('settings.account.title')) })).not.toBeInTheDocument();
    expect(screen.queryByText(copy('settings.account.signedOut'))).not.toBeInTheDocument();
  });
});

describe('Settings, remote backend (AC7)', () => {
  it('signed out: one row titled Cuenta with the subtitle "Iniciar sesión", and no request', () => {
    const client = makeFakeClient({ account: null });
    renderSettings(client);
    expect(rowButton()).toHaveTextContent(copy('settings.account.signedOut'));
    expect(client.getAccount).not.toHaveBeenCalled();
  });

  it('sits directly under the language field and before the first divider', () => {
    const client = makeFakeClient({ account: null });
    const { container } = renderSettings(client);
    const select = screen.getByRole('combobox');
    const firstRule = container.querySelector('hr');
    const row = rowButton();
    expect(select.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(firstRule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('signed in: the subtitle is the email, with no request (the date is not stale)', () => {
    const client = makeFakeClient({ account: {} });
    renderSettings(client);
    expect(rowButton()).toHaveTextContent(EMAIL);
    expect(client.getAccount).not.toHaveBeenCalled();
  });

  it('pending: "Eliminación pendiente · <locale date>", still with no request', () => {
    const client = makeFakeClient({ account: { deletionScheduledFor: at(5 * DAY) } });
    renderSettings(client);
    expect(rowButton()).toHaveTextContent(copy('settings.account.pending', { date: fmtDate(at(5 * DAY)) }));
    expect(client.getAccount).not.toHaveBeenCalled();
  });

  it('the pending date is formatted in the UI locale', () => {
    const client = makeFakeClient({ account: { deletionScheduledFor: at(5 * DAY) } });
    renderWithBackend({ client, entries: ['/settings'], locale: 'en' });
    expect(screen.getByRole('button', { name: new RegExp(copy('settings.account.title', undefined, 'en')) })).toHaveTextContent(
      copy('settings.account.pending', { date: fmtDate(at(5 * DAY), 'en') }, 'en')
    );
  });

  it('activating the row opens /account', async () => {
    const user = userEvent.setup();
    const client = makeFakeClient({ account: null });
    renderSettings(client);
    await user.click(rowButton());
    expect(pathnameNow()).toBe('/account');
  });
});

describe('Settings, a stored date that is no longer trustworthy (AC39, D29)', () => {
  it('a date 1 h ahead is pending and triggers no refresh', () => {
    const client = makeFakeClient({ account: { deletionScheduledFor: at(HOUR) } });
    renderSettings(client);
    expect(rowButton()).toHaveTextContent(copy('settings.account.pending', { date: fmtDate(at(HOUR)) }));
    expect(client.getAccount).not.toHaveBeenCalled();
  });

  it('a date 25 h in the past is unknown: the row shows the email, no pending label, no past date, and exactly one getAccount()', async () => {
    const stale = at(-25 * HOUR);
    const client = makeFakeClient({ account: { deletionScheduledFor: stale } });
    delete client.state.server.deletionScheduledFor; // the server's truth: not scheduled (restored elsewhere)
    renderSettings(client);
    expect(rowButton()).toHaveTextContent(EMAIL);
    expect(rowButton()).not.toHaveTextContent(fmtDate(stale));
    await waitFor(() => expect(client.getAccount).toHaveBeenCalledTimes(1));
    await settle();
    expect(client.getAccount).toHaveBeenCalledTimes(1);
    expect(rowButton()).toHaveTextContent(EMAIL);
    expect(rowButton()).not.toHaveTextContent(copy('settings.account.pending', { date: '' }).replace(/\s*·\s*$/, ''));
  });

  it('a refresh that still reports the same stale date does not loop: one call, still no pending label', async () => {
    const stale = at(-25 * HOUR);
    const client = makeFakeClient({ account: { deletionScheduledFor: stale } });
    renderSettings(client);
    await waitFor(() => expect(client.getAccount).toHaveBeenCalledTimes(1));
    await settle(60);
    expect(client.getAccount).toHaveBeenCalledTimes(1);
    expect(rowButton()).not.toHaveTextContent(fmtDate(stale));
  });

  it('the refresh may find a date in the future again: the row turns pending with the new date', async () => {
    const client = makeFakeClient({ account: { deletionScheduledFor: at(-25 * HOUR) } });
    client.state.server.deletionScheduledFor = at(3 * DAY);
    renderSettings(client);
    await waitFor(() => expect(rowButton()).toHaveTextContent(copy('settings.account.pending', { date: fmtDate(at(3 * DAY)) })));
  });

  it('a 401 on that refresh clears the session and the row reads "Iniciar sesión", silently (no alert)', async () => {
    const client = makeFakeClient({ account: { deletionScheduledFor: at(-25 * HOUR) } }).dieOn('getAccount');
    renderSettings(client);
    await waitFor(() => expect(rowButton()).toHaveTextContent(copy('settings.account.signedOut')));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(client.getAccount).toHaveBeenCalledTimes(1);
  });

  it('offline on that refresh leaves the email, no pending label, no error', async () => {
    const client = makeFakeClient({
      account: { deletionScheduledFor: at(-25 * HOUR) },
      overrides: {
        getAccount: async () => {
          throw backendError('backend_unavailable');
        },
      },
    });
    renderSettings(client);
    await waitFor(() => expect(client.getAccount).toHaveBeenCalledTimes(1));
    await settle();
    expect(rowButton()).toHaveTextContent(EMAIL);
    expect(rowButton()).not.toHaveTextContent(fmtDate(at(-25 * HOUR)));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('with no stored session Settings makes no request at all', () => {
    const client = makeFakeClient({ session: null });
    renderSettings(client);
    for (const name of ['getAccount', 'requestCode', 'listDevices', 'setSyncEnabled']) expect(client[name]).not.toHaveBeenCalled();
  });
});
