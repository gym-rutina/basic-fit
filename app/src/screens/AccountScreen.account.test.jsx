import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithBackend, pathnameNow } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, backendError, deferred, EMAIL, TOKEN, SERVER_MESSAGE } from '../test-utils/fakeBackend.js';
import { copy, fmtDate } from '../test-utils/copy.js';
import { emailInput, button, maybeButton, text, maybeText, findAnyText, filledAlerts } from '../test-utils/accountUi.js';
import { pressSystemBack, resetHashTo } from '../test-utils/history.js';

/**
 * account-and-devices-ui F2, F3 / AC15–AC18, AC26, AC28 (tech-plan §5.3) — the
 * signed-in view: the one refresh on open, Sign out, the Delete sheet and what
 * follows (pending banner, Settings subtitle). Restore, stale dates and the
 * post-purge notice are in AccountScreen.restore.test.jsx.
 */


beforeEach(() => {
  localStorage.clear();
  resetHashTo('#/account');
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const signedIn = (account = {}, over = {}) => makeFakeClient({ account, ...over });
const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const deleteSheet = () => screen.getByRole('alertdialog', { name: copy('account.delete.title') });

describe('opening /account signed in (AC15, AC21, AC28)', () => {
  it('refreshes the account exactly once, lists devices once, and shows email, Sign out, Devices and — last — Delete account', async () => {
    const client = signedIn();
    renderWithBackend({ client });
    expect(await screen.findByText(EMAIL)).toBeInTheDocument();
    await waitFor(() => expect(client.listDevices).toHaveBeenCalledTimes(1));
    expect(client.getAccount).toHaveBeenCalledTimes(1);
    expect(button('account.signOut')).toBeInTheDocument();
    expect(follows(text('devices.title'), button('account.delete.action'))).toBe(true);
    expect(screen.queryByLabelText(copy('account.email.label'))).not.toBeInTheDocument();
  });

  it('never renders the session token and writes nothing to storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderWithBackend({ client: signedIn() });
    await screen.findByText(EMAIL);
    expect(document.body.textContent).not.toContain(TOKEN);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('a refresh that fails offline keeps the stored account and shows a passive "could not refresh" line, not an alert', async () => {
    const client = signedIn(
      {},
      {
        overrides: {
          getAccount: async () => {
            throw backendError('backend_unavailable');
          },
        },
      }
    );
    renderWithBackend({ client });
    const line = await screen.findByText(copy('account.refreshFailed'));
    expect(line.closest('[role="alert"]')).toBeNull();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(button('account.signOut')).toBeEnabled();
  });

  it('a dead token on that refresh ends in the signed-out email step with the session-ended line (F7, AC26)', async () => {
    const client = signedIn().dieOn('getAccount');
    renderWithBackend({ client });
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.getByText(copy('account.notice.sessionEnded'))).toBeInTheDocument();
    expect(maybeText('account.notice.purged')).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
  });

  it('the session-ended line goes away on the first Send code', async () => {
    const user = userEvent.setup();
    const client = signedIn().dieOn('getAccount');
    renderWithBackend({ client });
    await screen.findByText(copy('account.notice.sessionEnded'));
    await user.type(emailInput(), EMAIL);
    await user.click(button('account.email.send'));
    await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) });
    expect(maybeText('account.notice.sessionEnded')).not.toBeInTheDocument();
  });

  it('the Back control mirrors Settings: it goes back one entry', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedIn(), entries: ['/settings', '/account'], index: 1 });
    await screen.findByText(EMAIL);
    await user.click(screen.getByRole('button', { name: copy('common.back') }));
    expect(pathnameNow()).toBe('/settings');
  });
});

describe('Sign out (AC16, D10)', () => {
  it('calls signOut once, shows the email step and a polite "Sesión cerrada", and never calls signInWithCode', async () => {
    const user = userEvent.setup();
    const client = signedIn();
    renderWithBackend({ client });
    await screen.findByText(EMAIL);
    await user.click(button('account.signOut'));
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(client.signOut).toHaveBeenCalledTimes(1);
    expect(client.signInWithCode).not.toHaveBeenCalled();
    expect((await findAnyText('account.signedOutStatus')).length).toBeGreaterThan(0);
  });

  it('is signed out even when signOut() rejects (the seam already dropped the local session)', async () => {
    const user = userEvent.setup();
    const client = signedIn();
    client.signOut = vi.fn(async () => {
      client.state.session = null;
      throw backendError('backend_unavailable');
    });
    renderWithBackend({ client });
    await screen.findByText(EMAIL);
    await user.click(button('account.signOut'));
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.queryByText(EMAIL)).not.toBeInTheDocument();
  });

  it('while signing out the button is busy and disabled and a second tap sends nothing', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const client = signedIn({}, { overrides: { signOut: () => pending.promise } });
    renderWithBackend({ client });
    await screen.findByText(EMAIL);
    await user.click(button('account.signOut'));
    const busy = button('account.signingOut');
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(client.signOut).toHaveBeenCalledTimes(1);
    client.state.session = null;
    pending.resolve();
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
  });
});

describe('Delete account — the sheet (AC17)', () => {
  async function openSheet(user, client = signedIn()) {
    renderWithBackend({ client });
    await screen.findByText(EMAIL);
    await user.click(button('account.delete.action'));
    return client;
  }

  it('is a danger alertdialog that states the 15-day grace, restore-only-until-then, device data untouched, watches PAUSED with their queue, and unsynced watch workouts LOST after the purge', async () => {
    const user = userEvent.setup();
    await openSheet(user);
    const dialog = deleteSheet();
    expect(within(dialog).getByText(copy('account.delete.body'))).toBeInTheDocument();
    expect(within(dialog).getByText(copy('account.delete.bodyWatches'))).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: copy('account.delete.action') })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: copy('common.cancel') })).toBeInTheDocument();
  });

  it('Cancel closes it with no request and returns focus to the Delete account button', async () => {
    const user = userEvent.setup();
    const client = await openSheet(user);
    await user.click(within(deleteSheet()).getByRole('button', { name: copy('common.cancel') }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(client.deleteAccount).not.toHaveBeenCalled();
    expect(button('account.delete.action')).toHaveFocus();
  });

  it('system Back closes it with no request', async () => {
    const user = userEvent.setup();
    const client = await openSheet(user);
    await pressSystemBack();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(client.deleteAccount).not.toHaveBeenCalled();
  });

  it('while busy: the primary and Cancel are disabled and Escape and system Back are ignored', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const client = signedIn({}, { overrides: { deleteAccount: () => pending.promise } });
    await openSheet(user, client);
    await user.click(within(deleteSheet()).getByRole('button', { name: copy('account.delete.action') }));
    const dialog = deleteSheet();
    expect(within(dialog).getByRole('button', { name: copy('account.delete.busy') })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: copy('common.cancel') })).toBeDisabled();
    await user.keyboard('{Escape}');
    await pressSystemBack();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(client.deleteAccount).toHaveBeenCalledTimes(1);
    pending.resolve({ deletedWithin: 'P16D' });
  });

  it('a failure keeps the sheet open with an inline error and the confirm usable again; offline has its own line', async () => {
    const user = userEvent.setup();
    const client = signedIn();
    client.deleteAccount.mockRejectedValueOnce(backendError('backend_unavailable'));
    client.deleteAccount.mockRejectedValueOnce(backendError('internal'));
    await openSheet(user, client);
    await user.click(within(deleteSheet()).getByRole('button', { name: copy('account.delete.action') }));
    expect(await within(deleteSheet()).findByText(copy('account.error.offline'))).toBeInTheDocument();
    await user.click(within(deleteSheet()).getByRole('button', { name: copy('account.delete.action') }));
    expect(await within(deleteSheet()).findByText(copy('account.delete.error'))).toBeInTheDocument();
    expect(within(deleteSheet()).getByRole('button', { name: copy('account.delete.action') })).toBeEnabled();
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
  });

  it('a dead token during the request closes the sheet and ends in the signed-out view (F7)', async () => {
    const user = userEvent.setup();
    const client = signedIn().dieOn('deleteAccount');
    await openSheet(user, client);
    await user.click(within(deleteSheet()).getByRole('button', { name: copy('account.delete.action') }));
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('after Delete account (AC18, D12)', () => {
  async function deleteIt(user, client) {
    renderWithBackend({ client });
    await screen.findByText(EMAIL);
    await user.click(button('account.delete.action'));
    await user.click(within(deleteSheet()).getByRole('button', { name: copy('account.delete.action') }));
    await screen.findByText(copy('account.pending.title'));
  }

  it('calls deleteAccount once and shows the pending banner with the locale-formatted date; Sync, Devices and Delete are gone; Restore and Sign out remain', async () => {
    const user = userEvent.setup();
    const client = signedIn({ syncEnabled: true });
    await deleteIt(user, client);
    expect(client.deleteAccount).toHaveBeenCalledTimes(1);
    const date = client.state.session.account.deletionScheduledFor;
    expect(screen.getByText(copy('account.pending.bodyDate', { date: fmtDate(date) }))).toBeInTheDocument();
    expect(button('account.pending.restore')).toBeEnabled();
    expect(button('account.signOut')).toBeEnabled();
    expect(maybeButton('account.delete.action')).not.toBeInTheDocument();
    expect(maybeText('devices.title')).not.toBeInTheDocument();
    expect(maybeText('sync.title')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: new RegExp(copy('sync.title')) })).not.toBeInTheDocument();
  });

  it('the pending heading takes focus (the screen moved from the signed-in view to the banner)', async () => {
    const user = userEvent.setup();
    await deleteIt(user, signedIn());
    expect(screen.getByText(copy('account.pending.title'))).toHaveFocus();
  });

  it('while pending no Devices request is made (every call but account/restore/sign-out answers 403 during the grace)', async () => {
    const user = userEvent.setup();
    const client = signedIn();
    await deleteIt(user, client);
    const callsAfterDelete = client.listDevices.mock.calls.length;
    await new Promise((r) => setTimeout(r, 30));
    expect(client.listDevices.mock.calls.length).toBe(callsAfterDelete);
    expect(client.setSyncEnabled).not.toHaveBeenCalled();
  });

  it('when the seam could not store the date yet, the banner uses the "within 16 days" fallback and the Settings row reads "Eliminación pendiente" with no date (SF15)', async () => {
    const user = userEvent.setup();
    const client = signedIn(
      {},
      {
        overrides: {
          deleteAccount: async () => ({ deletedWithin: 'P16D' }), // best-effort getAccount failed: no date stored
        },
      }
    );
    renderWithBackend({ client, entries: ['/settings', '/account'], index: 1 });
    await screen.findByText(EMAIL);
    await user.click(button('account.delete.action'));
    await user.click(within(deleteSheet()).getByRole('button', { name: copy('account.delete.action') }));
    expect(await screen.findByText(copy('account.pending.bodyFallback'))).toBeInTheDocument();
    expect(maybeText('account.pending.bodyDate', { date: '' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: copy('common.back') }));
    const row = await screen.findByRole('button', { name: new RegExp(copy('settings.account.title')) });
    expect(row).toHaveTextContent(copy('settings.account.pendingNoDate'));
  });
});

describe('what the account screen never does', () => {
  it('no request goes out for the Plus status (D4/DD-004), and no Plus call button or CTA appears', async () => {
    const client = signedIn();
    renderWithBackend({ client });
    await screen.findByText(EMAIL);
    expect(client.getSubscription).not.toHaveBeenCalled();
    expect(filledAlerts()).toEqual([]);
  });
});
