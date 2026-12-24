import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithBackend } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, makeDevice, backendError, deferred, EMAIL, DAY } from '../test-utils/fakeBackend.js';
import { copy } from '../test-utils/copy.js';
import { button, maybeButton, text, maybeText, findAnyText, filledAlerts } from '../test-utils/accountUi.js';
import { pressSystemBack, resetHashTo } from '../test-utils/history.js';

/**
 * account-and-devices-ui F8 / AC34–AC38 (tech-plan §5.4) — the Sync row: a verb
 * BUTTON (UX R1: no switch), Turn on → setSyncEnabled(true) then getAccount()
 * (the seam does not patch syncEnabled into the stored session, D14), the
 * Turn-off confirm sheet, and every error by `code`. The fake client reproduces
 * the seam's "setSyncEnabled does not patch the session", so a screen that skips
 * the follow-up getAccount() keeps showing the old state and fails here.
 */

beforeEach(() => {
  localStorage.clear();
  resetHashTo('#/account');
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const syncGroup = () => screen.getByRole('group', { name: new RegExp(copy('sync.title')) });
const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const offSheet = () => screen.getByRole('alertdialog', { name: copy('sync.off.title') });
const signedIn = (account = {}, over = {}) => makeFakeClient({ account, ...over });
const consent = () => screen.getByRole('dialog', { name: copy('sync.consent.title') });

/** Turn on, then agree on the consent sheet (cloud-sync AC5). */
async function turnOn(user) {
  await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOn') }));
  await user.click(within(consent()).getByRole('button', { name: copy('sync.consent.agree') }));
}

async function mount(client) {
  renderWithBackend({ client });
  await screen.findByText(EMAIL);
  await waitFor(() => expect(client.getAccount).toHaveBeenCalledTimes(1));
  return userEvent.setup();
}

describe('the Sync row (AC34)', () => {
  it('Off: a labelled group with the state, one action button named for the NEXT action, and the Plus caption; no switch role', async () => {
    const client = signedIn({ syncEnabled: false });
    await mount(client);
    const group = syncGroup();
    expect(group).toHaveTextContent(copy('sync.state.off'));
    const turnOn = within(group).getByRole('button', { name: copy('sync.turnOn') });
    expect(turnOn).toBeEnabled();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(turnOn).not.toHaveAttribute('aria-pressed');
    expect(within(group).getByText(copy('sync.caption.off'))).toBeInTheDocument();
    expect(maybeText('sync.caption.on')).not.toBeInTheDocument();
    const describedBy = (turnOn.getAttribute('aria-describedby') || '').split(/\s+/).map((id) => document.getElementById(id));
    expect(describedBy.some((el) => el && el.textContent.includes(copy('sync.caption.off')))).toBe(true);
  });

  it('On: state On, button "Desactivar", and the caption that says this app does not upload training yet (AC38)', async () => {
    await mount(signedIn({ syncEnabled: true }));
    const group = syncGroup();
    expect(group).toHaveTextContent(copy('sync.state.on'));
    expect(within(group).getByRole('button', { name: copy('sync.turnOff') })).toBeEnabled();
    expect(within(group).getByText(copy('sync.caption.on'))).toBeInTheDocument();
    expect(maybeText('sync.caption.off')).not.toBeInTheDocument();
  });

  it('sits between the account row and Devices, shown to every signed-in user without asking whether they are Plus', async () => {
    const client = signedIn({ syncEnabled: false });
    await mount(client);
    expect(follows(screen.getByText(EMAIL), syncGroup())).toBe(true);
    expect(follows(syncGroup(), text('devices.title'))).toBe(true);
    expect(client.getSubscription).not.toHaveBeenCalled();
  });

  it('is absent in the pending view', async () => {
    renderWithBackend({ client: signedIn({ deletionScheduledFor: new Date(Date.now() + 5 * DAY).toISOString() }) });
    await screen.findByText(copy('account.pending.title'));
    expect(screen.queryByRole('group', { name: new RegExp(copy('sync.title')) })).not.toBeInTheDocument();
  });
});

describe('Turn on (AC35)', () => {
  it('sends setSyncEnabled(true) ONCE while busy, then refreshes the account: row On, caption swaps, Add watch appears, a polite "sync is on"', async () => {
    const pending = deferred();
    const client = signedIn({ syncEnabled: false }, { overrides: { setSyncEnabled: () => pending.promise } });
    const user = await mount(client);
    expect(maybeButton('devices.add.title')).not.toBeInTheDocument();

    await turnOn(user);
    const busy = within(syncGroup()).getByRole('button', { name: copy('sync.turningOn') });
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(client.setSyncEnabled).toHaveBeenCalledTimes(1);
    expect(client.setSyncEnabled).toHaveBeenCalledWith(true);

    client.state.server.syncEnabled = true;
    pending.resolve({ enabled: true });
    expect(await within(syncGroup()).findByRole('button', { name: copy('sync.turnOff') })).toBeInTheDocument();
    await waitFor(() => expect(client.getAccount).toHaveBeenCalledTimes(2));
    expect(client.setSyncEnabled.mock.invocationCallOrder[0]).toBeLessThan(client.getAccount.mock.invocationCallOrder[1]);
    expect(within(syncGroup()).getByText(copy('sync.caption.on'))).toBeInTheDocument();
    expect((await findAnyText('sync.status.on')).length).toBeGreaterThan(0);
    expect(await screen.findByRole('button', { name: copy('devices.add.title') })).toBeInTheDocument();
  });

  it('when the follow-up getAccount() fails, the row still shows On (the value setSyncEnabled returned) and the passive "could not refresh" line shows', async () => {
    const client = signedIn({ syncEnabled: false });
    const user = await mount(client);
    client.getAccount.mockRejectedValueOnce(backendError('backend_unavailable'));
    await turnOn(user);
    expect(await within(syncGroup()).findByRole('button', { name: copy('sync.turnOff') })).toBeInTheDocument();
    expect(await screen.findByText(copy('account.refreshFailed'))).toBeInTheDocument();
  });

  it.each([
    ['plus_required', 'sync.note.plus'],
    ['not_implemented', 'sync.note.unavailable'],
  ])('%s → the caption is REPLACED by the passive note "%s": role status, no alert, control back to Turn on, session kept, no retry', async (code, key) => {
    const client = signedIn({ syncEnabled: false });
    const user = await mount(client);
    client.setSyncEnabled.mockRejectedValueOnce(backendError(code));
    await turnOn(user);
    const note = await screen.findByText(copy(key));
    expect(note.closest('[role="status"]')).not.toBeNull();
    expect(note.closest('[role="alert"]')).toBeNull();
    expect(filledAlerts()).toEqual([]);
    expect(maybeText('sync.caption.off')).not.toBeInTheDocument();
    expect(within(syncGroup()).getByRole('button', { name: copy('sync.turnOn') })).toBeEnabled();
    expect(syncGroup()).toHaveTextContent(copy('sync.state.off'));
    expect(client.signOut).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 40));
    expect(client.setSyncEnabled).toHaveBeenCalledTimes(1);
    expect(client.getSubscription).not.toHaveBeenCalled();
  });

  it('a note is component state: the next tap clears it, and a success replaces it with the success line', async () => {
    const client = signedIn({ syncEnabled: false });
    const user = await mount(client);
    client.setSyncEnabled.mockRejectedValueOnce(backendError('plus_required'));
    await turnOn(user);
    await screen.findByText(copy('sync.note.plus'));
    await turnOn(user);
    await within(syncGroup()).findByRole('button', { name: copy('sync.turnOff') });
    expect(maybeText('sync.note.plus')).not.toBeInTheDocument();
  });

  it.each([
    ['backend_unavailable', 'account.error.offline'],
    ['internal', 'account.error.generic'],
  ])('%s → an alert "%s" inside the consent sheet; Cancel leaves the row Off', async (code, key) => {
    const client = signedIn({ syncEnabled: false });
    const user = await mount(client);
    client.setSyncEnabled.mockRejectedValueOnce(backendError(code));
    await turnOn(user);
    const alert = await within(consent()).findByText(copy(key));
    expect(alert.closest('[role="alert"]')).not.toBeNull();
    expect(within(consent()).getByRole('button', { name: copy('sync.consent.agree') })).toBeEnabled();
    await user.click(within(consent()).getByRole('button', { name: copy('common.cancel') }));
    expect(within(syncGroup()).getByText(copy('sync.caption.off'))).toBeInTheDocument();
    expect(within(syncGroup()).getByRole('button', { name: copy('sync.turnOn') })).toBeEnabled();
    expect(screen.queryByText(copy('sync.note.plus'))).not.toBeInTheDocument();
  });

  it('account_deletion_pending → refreshes the account and shows the pending view', async () => {
    const client = signedIn({ syncEnabled: false });
    const user = await mount(client);
    client.setSyncEnabled.mockImplementationOnce(async () => {
      client.state.server.deletionScheduledFor = new Date(Date.now() + 5 * DAY).toISOString();
      throw backendError('account_deletion_pending');
    });
    await turnOn(user);
    expect(await screen.findByText(copy('account.pending.title'))).toBeInTheDocument();
    expect(client.getAccount).toHaveBeenCalledTimes(2);
  });

  it('a dead token → the signed-out view (F7)', async () => {
    const client = signedIn({ syncEnabled: false });
    const user = await mount(client);
    client.dieOn('setSyncEnabled');
    await turnOn(user);
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.getByText(copy('account.notice.sessionEnded'))).toBeInTheDocument();
  });
});

describe('Turn off (AC36)', () => {
  const withWatch = () => signedIn({ syncEnabled: true }, { devices: [makeDevice()] });

  it('opens a danger confirm that says the cloud copy is deleted, linked watches stay linked but cannot start sessions, and device data is untouched — and sends NOTHING yet', async () => {
    const client = withWatch();
    const user = await mount(client);
    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    const sheet = offSheet();
    expect(within(sheet).getByText(copy('sync.off.body'))).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: copy('sync.off.confirm') })).toBeEnabled();
    expect(client.setSyncEnabled).not.toHaveBeenCalled();
  });

  it('Cancel and system Back close it without a request and return focus to the row button', async () => {
    const client = withWatch();
    const user = await mount(client);
    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    await user.click(within(offSheet()).getByRole('button', { name: copy('common.cancel') }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') })).toHaveFocus();

    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    await pressSystemBack();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(client.setSyncEnabled).not.toHaveBeenCalled();
  });

  it('Confirm sends setSyncEnabled(false) then refreshes: row Off, Add watch hidden, the device list stays, a polite "sync is off"', async () => {
    const client = withWatch();
    const user = await mount(client);
    await screen.findByRole('button', { name: copy('devices.add.title') });
    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    await user.click(within(offSheet()).getByRole('button', { name: copy('sync.off.confirm') }));
    expect(await within(syncGroup()).findByRole('button', { name: copy('sync.turnOn') })).toBeInTheDocument();
    expect(client.setSyncEnabled).toHaveBeenCalledTimes(1);
    expect(client.setSyncEnabled).toHaveBeenCalledWith(false);
    await waitFor(() => expect(client.getAccount).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(maybeButton('devices.add.title')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy('devices.unlink.aria', { name: 'Amazfit GTR 4' }) })).toBeInTheDocument();
    expect((await findAnyText('sync.status.off')).length).toBeGreaterThan(0);
  });

  it('while busy: the label is "Desactivando…", both buttons are disabled, and Escape and system Back are ignored', async () => {
    const pending = deferred();
    const client = signedIn({ syncEnabled: true }, { overrides: { setSyncEnabled: () => pending.promise } });
    const user = await mount(client);
    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    await user.click(within(offSheet()).getByRole('button', { name: copy('sync.off.confirm') }));
    const sheet = offSheet();
    expect(within(sheet).getByRole('button', { name: copy('sync.off.busy') })).toBeDisabled();
    expect(within(sheet).getByRole('button', { name: copy('common.cancel') })).toBeDisabled();
    await user.keyboard('{Escape}');
    await pressSystemBack();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    client.state.server.syncEnabled = false;
    pending.resolve({ enabled: false });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it.each([
    ['backend_unavailable', 'account.error.offline'],
    ['internal', 'sync.off.error'],
  ])('%s keeps the sheet open with the inline error "%s" and the confirm usable again', async (code, key) => {
    const client = signedIn({ syncEnabled: true });
    const user = await mount(client);
    client.setSyncEnabled.mockRejectedValueOnce(backendError(code));
    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    await user.click(within(offSheet()).getByRole('button', { name: copy('sync.off.confirm') }));
    expect(await within(offSheet()).findByText(copy(key))).toBeInTheDocument();
    expect(within(offSheet()).getByRole('button', { name: copy('sync.off.confirm') })).toBeEnabled();
    expect(syncGroup()).toHaveTextContent(copy('sync.state.on'));
  });

  it('a dead token closes the sheet and ends in the signed-out view; account_deletion_pending closes it and shows the pending view', async () => {
    const dead = signedIn({ syncEnabled: true });
    const user = await mount(dead);
    dead.dieOn('setSyncEnabled');
    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    await user.click(within(offSheet()).getByRole('button', { name: copy('sync.off.confirm') }));
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('account_deletion_pending on Turn off closes the sheet and shows the pending view', async () => {
    const client = signedIn({ syncEnabled: true });
    const user = await mount(client);
    client.setSyncEnabled.mockImplementationOnce(async () => {
      client.state.server.deletionScheduledFor = new Date(Date.now() + 5 * DAY).toISOString();
      throw backendError('account_deletion_pending');
    });
    await user.click(within(syncGroup()).getByRole('button', { name: copy('sync.turnOff') }));
    await user.click(within(offSheet()).getByRole('button', { name: copy('sync.off.confirm') }));
    expect(await screen.findByText(copy('account.pending.title'))).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
