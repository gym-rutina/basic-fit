import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithBackend } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, makeDevice, backendError, deferred, EMAIL, SERVER_MESSAGE, DAY } from '../test-utils/fakeBackend.js';
import { copy, fmtDate } from '../test-utils/copy.js';
import { box, boxValues, button, maybeButton, text, maybeText, findAnyText, filledAlerts, typeCode } from '../test-utils/accountUi.js';
import { pressSystemBack, resetHashTo } from '../test-utils/history.js';

/**
 * account-and-devices-ui F5, F6 / AC21–AC25 (tech-plan §5.5) — the Devices
 * section (every list state, absent on not_implemented), the Add watch dialog
 * (all claim errors by `code`), the "Turn on sync" path from the Devices note,
 * and Unlink. Fake client: claim appends a device to the server list, revoke
 * removes it; `listDevices` is asserted to be called once (a claim appends the
 * returned Device without reloading).
 */

const GTR = makeDevice(); // linked 10 Dec, last seen 20 Dec, named
const BALANCE = makeDevice({ deviceId: 'dev_2', model: 'Balance', deviceName: null, lastSeenAt: null, linkedAt: '2026-12-15T09:00:00.000Z' });

let scrollSpy;
beforeEach(() => {
  localStorage.clear();
  resetHashTo('#/account');
  scrollSpy = vi.fn();
  Element.prototype.scrollIntoView = scrollSpy; // jsdom does not implement it
});
afterEach(() => {
  vi.restoreAllMocks();
  delete Element.prototype.scrollIntoView;
  localStorage.clear();
});

const addButton = () => screen.getByRole('button', { name: copy('devices.add.title') });
const maybeAdd = () => screen.queryByRole('button', { name: copy('devices.add.title') });
const dialog = () => screen.getByRole('dialog', { name: copy('devices.add.title') });
const syncGroup = () => screen.getByRole('group', { name: new RegExp(copy('sync.title')) });
const unlinkBtn = (name) => screen.getByRole('button', { name: copy('devices.unlink.aria', { name }) });
const unlinkSheet = (name) => screen.getByRole('alertdialog', { name: copy('devices.unlink.title', { name }) });

async function mount({ syncEnabled = true, devices = [GTR], overrides = {} } = {}) {
  const client = makeFakeClient({ account: { syncEnabled }, devices, overrides });
  renderWithBackend({ client });
  await screen.findByText(EMAIL);
  return { client, user: userEvent.setup() };
}
async function mountLoaded(opts) {
  const ctx = await mount(opts);
  await waitFor(() => expect(ctx.client.listDevices).toHaveBeenCalledTimes(1));
  await screen.findByText(copy('devices.title'));
  await waitFor(() => expect(screen.queryByText(copy('devices.loading'))).not.toBeInTheDocument());
  return ctx;
}

describe('the list (AC21)', () => {
  it('loading: the section label, a busy region and a polite "Cargando dispositivos…"; no Add watch yet', async () => {
    const gate = deferred();
    await mount({ overrides: { listDevices: () => gate.promise } });
    expect(text('devices.title')).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect((await findAnyText('devices.loading')).length).toBeGreaterThan(0);
    expect(maybeAdd()).not.toBeInTheDocument();
    expect(maybeText('devices.empty')).not.toBeInTheDocument();
    gate.resolve([]);
    expect(await screen.findByText(copy('devices.empty'))).toBeInTheDocument();
  });

  it('empty with sync on: "no linked devices" and the Add watch button', async () => {
    await mountLoaded({ devices: [] });
    expect(text('devices.empty')).toBeInTheDocument();
    expect(addButton()).toBeEnabled();
    expect(maybeText('devices.note.needsSync')).not.toBeInTheDocument();
  });

  it('empty with sync off: the empty line, the "needs sync" note and a ghost "Activar sincronización"; no Add watch', async () => {
    await mountLoaded({ syncEnabled: false, devices: [] });
    expect(text('devices.empty')).toBeInTheDocument();
    expect(text('devices.note.needsSync')).toBeInTheDocument();
    expect(button('devices.note.turnOnSync')).toBeEnabled();
    expect(maybeAdd()).not.toBeInTheDocument();
  });

  it('a list: compact two-line rows — name (model), last-synced date or "not synced yet"; the linked date is not shown', async () => {
    await mountLoaded({ devices: [GTR, BALANCE] });
    const list = screen.getByRole('list', { name: copy('devices.listLabel') });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Amazfit GTR 4')).toBeInTheDocument();
    expect(rows[0]).toHaveTextContent(copy('devices.synced', { date: fmtDate(GTR.lastSeenAt) }));
    expect(rows[0]).toHaveTextContent('GTR 4');
    expect(within(rows[1]).getByText('Balance')).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent(copy('devices.neverSynced'));
    expect(screen.queryByText(fmtDate(GTR.linkedAt), { exact: false })).not.toBeInTheDocument();
    expect(screen.queryByText(fmtDate(BALANCE.linkedAt), { exact: false })).not.toBeInTheDocument();
  });

  it('an unnamed device is shown once, by its model (no "Balance · Balance")', async () => {
    await mountLoaded({ devices: [BALANCE] });
    expect(screen.getAllByText(/Balance/)).toHaveLength(1);
  });

  it('each row has an icon-only Unlink button whose accessible name carries the device', async () => {
    await mountLoaded({ devices: [GTR, BALANCE] });
    expect(unlinkBtn('Amazfit GTR 4')).toHaveAttribute('title', copy('devices.unlink.aria', { name: 'Amazfit GTR 4' }));
    expect(unlinkBtn('Balance')).toBeInTheDocument();
  });

  it('with sync off the list and Unlink stay, and the note with the turn-on path sits under the rows; no Add watch', async () => {
    await mountLoaded({ syncEnabled: false, devices: [GTR] });
    expect(unlinkBtn('Amazfit GTR 4')).toBeInTheDocument();
    expect(text('devices.note.needsSync')).toBeInTheDocument();
    expect(button('devices.note.turnOnSync')).toBeInTheDocument();
    expect(maybeAdd()).not.toBeInTheDocument();
  });

  it.each([
    ['backend_unavailable', 'devices.loadOffline'],
    ['internal', 'devices.loadError'],
  ])('a failed load (%s) shows "%s" with Retry and no Add watch; Retry loads again', async (code, key) => {
    const user = userEvent.setup();
    const failing = makeFakeClient({ account: { syncEnabled: true }, devices: [GTR] });
    failing.listDevices.mockRejectedValueOnce(backendError(code));
    renderWithBackend({ client: failing });
    expect(await screen.findByText(copy(key))).toBeInTheDocument();
    expect(maybeAdd()).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
    await user.click(button('common.retry'));
    expect(await screen.findByText('Amazfit GTR 4')).toBeInTheDocument();
    expect(failing.listDevices).toHaveBeenCalledTimes(2);
    expect(maybeText(key)).not.toBeInTheDocument();
  });

  it.each(['not_implemented', 'unknown_tenant', 'contract_version_unsupported'])('%s on the list → the whole section is ABSENT: no heading, note, Retry or Add watch, and it is not retried', async (code) => {
    const client = makeFakeClient({ account: { syncEnabled: true } });
    client.listDevices.mockRejectedValue(backendError(code));
    renderWithBackend({ client });
    await screen.findByText(EMAIL);
    await waitFor(() => expect(client.listDevices).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 40));
    expect(maybeText('devices.title')).not.toBeInTheDocument();
    expect(maybeButton('common.retry')).not.toBeInTheDocument();
    expect(maybeAdd()).not.toBeInTheDocument();
    expect(maybeText('devices.note.needsSync')).not.toBeInTheDocument();
    expect(maybeText('devices.loadError')).not.toBeInTheDocument();
    expect(filledAlerts()).toEqual([]);
    expect(client.listDevices).toHaveBeenCalledTimes(1);
    // the rest of the screen is intact
    expect(syncGroup()).toBeInTheDocument();
    expect(button('account.delete.action')).toBeInTheDocument();
  });

  it('account_deletion_pending on the list refreshes the account and shows the pending view', async () => {
    const client = makeFakeClient({ account: { syncEnabled: true } });
    client.listDevices.mockImplementationOnce(async () => {
      client.state.server.deletionScheduledFor = new Date(Date.now() + 5 * DAY).toISOString();
      throw backendError('account_deletion_pending');
    });
    renderWithBackend({ client });
    expect(await screen.findByText(copy('account.pending.title'))).toBeInTheDocument();
  });

  it('a dead token on the list ends in the signed-out view', async () => {
    const client = makeFakeClient({ account: { syncEnabled: true } }).dieOn('listDevices');
    renderWithBackend({ client });
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
  });
});

describe('Add watch dialog (AC22)', () => {
  it('there is no claim form until the button is pressed; the dialog holds the sentence, six boxes (box 1 focused), a disabled Link and Cancel', async () => {
    const { user } = await mountLoaded();
    expect(screen.queryByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) })).not.toBeInTheDocument();
    await user.click(addButton());
    const d = dialog();
    expect(within(d).getByText(copy('devices.add.body'))).toBeInTheDocument();
    expect(within(d).getAllByRole('textbox')).toHaveLength(6);
    expect(box(1)).toHaveFocus();
    expect(within(d).getByRole('button', { name: copy('devices.claim.action') })).toBeDisabled();
    expect(within(d).getByRole('button', { name: copy('common.cancel') })).toBeEnabled();
  });

  it('Cancel and system Back close it, send nothing and return the focus to Add watch', async () => {
    const { client, user } = await mountLoaded();
    await user.click(addButton());
    await user.click(within(dialog()).getByRole('button', { name: copy('common.cancel') }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(addButton()).toHaveFocus();
    await user.click(addButton());
    await pressSystemBack();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(client.claimDevice).not.toHaveBeenCalled();
  });

  it('Link is enabled at six digits only, sends the code as a STRING (zeros kept) once, closes the dialog, appends the returned device WITHOUT reloading, announces it and returns focus to Add watch', async () => {
    const { client, user } = await mountLoaded();
    await user.click(addButton());
    await typeCode(user, '00012');
    expect(within(dialog()).getByRole('button', { name: copy('devices.claim.action') })).toBeDisabled();
    await user.keyboard('3');
    expect(client.claimDevice).not.toHaveBeenCalled();
    await user.click(within(dialog()).getByRole('button', { name: copy('devices.claim.action') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(client.claimDevice).toHaveBeenCalledTimes(1);
    expect(client.claimDevice).toHaveBeenCalledWith('000123');
    expect(await screen.findByText('Amazfit Balance')).toBeInTheDocument();
    expect(screen.getByText('Amazfit GTR 4')).toBeInTheDocument();
    expect(client.listDevices).toHaveBeenCalledTimes(1);
    expect((await findAnyText('devices.claim.success', { name: 'Amazfit Balance' })).length).toBeGreaterThan(0);
    await waitFor(() => expect(addButton()).toHaveFocus());
  });

  it('while linking: boxes read-only, the button says "Vinculando…", Cancel is disabled, and Escape and system Back are ignored', async () => {
    const gate = deferred();
    const { client, user } = await mountLoaded({ overrides: { claimDevice: () => gate.promise } });
    await user.click(addButton());
    await typeCode(user, '123456');
    await user.click(within(dialog()).getByRole('button', { name: copy('devices.claim.action') }));
    const d = dialog();
    expect(within(d).getByRole('button', { name: copy('devices.claim.busy') })).toBeDisabled();
    expect(within(d).getByRole('button', { name: copy('common.cancel') })).toBeDisabled();
    for (let n = 1; n <= 6; n += 1) expect(box(n)).toHaveAttribute('readonly');
    await user.keyboard('{Escape}');
    await pressSystemBack();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(client.claimDevice).toHaveBeenCalledTimes(1);
    gate.resolve(makeDevice({ deviceId: 'dev_new', deviceName: 'Amazfit Balance', model: 'Balance' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('claim errors by code (AC24)', () => {
  async function claimWith(error, { serverSync } = {}) {
    const ctx = await mountLoaded();
    if (serverSync !== undefined) ctx.client.state.server.syncEnabled = serverSync; // what the post-claim refresh will find
    ctx.client.claimDevice.mockRejectedValueOnce(error);
    await ctx.user.click(addButton());
    await typeCode(ctx.user, '123456');
    await ctx.user.click(within(dialog()).getByRole('button', { name: copy('devices.claim.action') }));
    return ctx;
  }

  it('invalid_pairing_code → the message in an alert, the dialog and the digits kept, boxes invalid, focus on box 1', async () => {
    await claimWith(backendError('invalid_pairing_code'));
    const message = await within(dialog()).findByText(copy('devices.claim.invalidPairing'));
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(boxValues().join('')).toBe('123456');
    for (let n = 1; n <= 6; n += 1) expect(box(n)).toHaveAttribute('aria-invalid', 'true');
    expect(box(1)).toHaveFocus();
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
  });

  it.each([
    ['rate_limited', { retryAfter: 45 }, () => copy('account.error.rateLimited', { time: copy('common.secondsFull', { n: 45 }) })],
    ['rate_limited', { retryAfter: 3600 }, () => copy('account.code.later')],
    ['rate_limited', undefined, () => copy('account.error.rateLimitedGeneric')],
    ['backend_unavailable', undefined, () => copy('account.error.offline')],
    ['internal', undefined, () => copy('account.error.generic')],
  ])('%s %j → an alert inside the dialog, which stays open with the digits kept', async (code, details, expected) => {
    await claimWith(backendError(code, details));
    const message = await within(dialog()).findByText(expected());
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(boxValues().join('')).toBe('123456');
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
  });

  it('plus_required → the dialog closes, the note says linking is a Plus feature with NO turn-on button, the flag is refreshed (Add watch goes away)', async () => {
    const { client } = await claimWith(backendError('plus_required'), { serverSync: false }); // lapsed Plus: what the refresh will find
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText(copy('devices.note.needsPlus'))).toBeInTheDocument();
    expect(maybeButton('devices.note.turnOnSync')).not.toBeInTheDocument();
    await waitFor(() => expect(maybeAdd()).not.toBeInTheDocument());
    expect(client.getAccount).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Amazfit GTR 4')).toBeInTheDocument();
  });

  it('sync_not_enabled → the dialog closes and the "needs sync" note shows WITH the turn-on button; the flag is refreshed', async () => {
    const { client } = await claimWith(backendError('sync_not_enabled'), { serverSync: false });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText(copy('devices.note.needsSync'))).toBeInTheDocument();
    expect(button('devices.note.turnOnSync')).toBeEnabled();
    await waitFor(() => expect(maybeAdd()).not.toBeInTheDocument());
    expect(client.getAccount).toHaveBeenCalledTimes(2);
  });

  it('not_implemented → the dialog closes and a passive "linking isn\'t available yet" line shows (not an alert); Add watch stays; the next Add tap clears the line', async () => {
    const { user } = await claimWith(backendError('not_implemented'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const line = await screen.findByText(copy('devices.note.notAvailable'));
    expect(line.closest('[role="alert"]')).toBeNull();
    expect(addButton()).toBeInTheDocument();
    await user.click(addButton());
    expect(maybeText('devices.note.notAvailable')).not.toBeInTheDocument();
  });

  it('account_deletion_pending → the dialog closes, the account is refreshed and the pending view shows', async () => {
    const ctx = await mountLoaded();
    ctx.client.claimDevice.mockImplementationOnce(async () => {
      ctx.client.state.server.deletionScheduledFor = new Date(Date.now() + 5 * DAY).toISOString();
      throw backendError('account_deletion_pending');
    });
    await ctx.user.click(addButton());
    await typeCode(ctx.user, '123456');
    await ctx.user.click(within(dialog()).getByRole('button', { name: copy('devices.claim.action') }));
    expect(await screen.findByText(copy('account.pending.title'))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a dead token → the dialog closes and the signed-out view shows', async () => {
    const ctx = await mountLoaded();
    ctx.client.dieOn('claimDevice');
    await ctx.user.click(addButton());
    await typeCode(ctx.user, '123456');
    await ctx.user.click(within(dialog()).getByRole('button', { name: copy('devices.claim.action') }));
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('"Turn on sync" from the Devices note (AC23, UX R4: one handler, one busy state)', () => {
  it('runs the same setSyncEnabled(true) as the row: both buttons are busy together, then Add watch appears and takes focus', async () => {
    const gate = deferred();
    const { client, user } = await mountLoaded({ syncEnabled: false, devices: [], overrides: { setSyncEnabled: () => gate.promise } });
    await user.click(button('devices.note.turnOnSync'));
    await user.click(button('sync.consent.agree'));
    // the row, the note and the consent sheet's primary
    expect(screen.getAllByRole('button', { name: copy('sync.turningOn') })).toHaveLength(3);
    for (const b of screen.getAllByRole('button', { name: copy('sync.turningOn') })) expect(b).toBeDisabled();
    expect(client.setSyncEnabled).toHaveBeenCalledTimes(1);
    expect(client.setSyncEnabled).toHaveBeenCalledWith(true);

    client.state.server.syncEnabled = true;
    gate.resolve({ enabled: true });
    const add = await screen.findByRole('button', { name: copy('devices.add.title') });
    await waitFor(() => expect(add).toHaveFocus());
    expect(maybeButton('devices.note.turnOnSync')).not.toBeInTheDocument();
    expect(maybeText('devices.note.needsSync')).not.toBeInTheDocument();
  });

  it('a failure shows its result in the Sync row (Plus note), scrolls that row into view and moves focus to it', async () => {
    const { client, user } = await mountLoaded({ syncEnabled: false, devices: [] });
    client.setSyncEnabled.mockRejectedValueOnce(backendError('plus_required'));
    await user.click(button('devices.note.turnOnSync'));
    await user.click(button('sync.consent.agree'));
    expect(await screen.findByText(copy('sync.note.plus'))).toBeInTheDocument();
    const group = syncGroup();
    await waitFor(() => expect(group).toHaveFocus());
    expect(scrollSpy.mock.contexts).toContain(group);
    expect(maybeAdd()).not.toBeInTheDocument();
  });
});

describe('Unlink (AC25)', () => {
  it('opens a danger confirm naming the device: the watch is signed out and erases its data, queued sessions are lost, app data untouched; sends nothing yet', async () => {
    const { client, user } = await mountLoaded({ devices: [GTR, BALANCE] });
    await user.click(unlinkBtn('Amazfit GTR 4'));
    const sheet = unlinkSheet('Amazfit GTR 4');
    expect(within(sheet).getByText(copy('devices.unlink.body', { name: 'Amazfit GTR 4' }))).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: copy('devices.unlink.confirm') })).toBeEnabled();
    expect(client.revokeDevice).not.toHaveBeenCalled();
  });

  it('Cancel and system Back close it with no request', async () => {
    const { client, user } = await mountLoaded();
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await user.click(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('common.cancel') }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await pressSystemBack();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(client.revokeDevice).not.toHaveBeenCalled();
  });

  it('Confirm revokes by deviceId, removes the row, announces it, and puts focus on the next row\'s Unlink', async () => {
    const { client, user } = await mountLoaded({ devices: [GTR, BALANCE] });
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await user.click(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('devices.unlink.confirm') }));
    await waitFor(() => expect(screen.queryByText('Amazfit GTR 4')).not.toBeInTheDocument());
    expect(client.revokeDevice).toHaveBeenCalledTimes(1);
    expect(client.revokeDevice).toHaveBeenCalledWith('dev_1');
    expect((await findAnyText('devices.unlinked')).length).toBeGreaterThan(0);
    await waitFor(() => expect(unlinkBtn('Balance')).toHaveFocus());
  });

  it('removing the last device shows the empty line again', async () => {
    const { user } = await mountLoaded({ devices: [GTR] });
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await user.click(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('devices.unlink.confirm') }));
    expect(await screen.findByText(copy('devices.empty'))).toBeInTheDocument();
  });

  it('works with sync off (no Plus needed to revoke)', async () => {
    const { client, user } = await mountLoaded({ syncEnabled: false, devices: [GTR] });
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await user.click(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('devices.unlink.confirm') }));
    await waitFor(() => expect(client.revokeDevice).toHaveBeenCalledWith('dev_1'));
    await waitFor(() => expect(screen.queryByText('Amazfit GTR 4')).not.toBeInTheDocument());
  });

  it.each([
    ['backend_unavailable', 'account.error.offline'],
    ['internal', 'devices.unlink.error'],
  ])('a failure (%s) keeps the row and the sheet, shows "%s", and leaves the confirm usable', async (code, key) => {
    const { client, user } = await mountLoaded();
    client.revokeDevice.mockRejectedValueOnce(backendError(code));
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await user.click(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('devices.unlink.confirm') }));
    expect(await within(unlinkSheet('Amazfit GTR 4')).findByText(copy(key))).toBeInTheDocument();
    expect(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('devices.unlink.confirm') })).toBeEnabled();
    expect(screen.getAllByText('Amazfit GTR 4').length).toBeGreaterThan(0);
  });

  it('while busy: "Desvinculando…", buttons disabled, Escape and system Back ignored', async () => {
    const gate = deferred();
    const { user } = await mountLoaded({ overrides: { revokeDevice: () => gate.promise } });
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await user.click(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('devices.unlink.confirm') }));
    const sheet = unlinkSheet('Amazfit GTR 4');
    expect(within(sheet).getByRole('button', { name: copy('devices.unlink.busy') })).toBeDisabled();
    expect(within(sheet).getByRole('button', { name: copy('common.cancel') })).toBeDisabled();
    await user.keyboard('{Escape}');
    await pressSystemBack();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    gate.resolve();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('a dead token during the revoke ends in the signed-out view', async () => {
    const { client, user } = await mountLoaded();
    client.dieOn('revokeDevice');
    await user.click(unlinkBtn('Amazfit GTR 4'));
    await user.click(within(unlinkSheet('Amazfit GTR 4')).getByRole('button', { name: copy('devices.unlink.confirm') }));
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
  });
});
