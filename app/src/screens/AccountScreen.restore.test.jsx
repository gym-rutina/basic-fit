import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithBackend } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, makeDevice, backendError, deferred, EMAIL, SERVER_MESSAGE, DAY, HOUR } from '../test-utils/fakeBackend.js';
import { copy, fmtDate, clock } from '../test-utils/copy.js';
import { emailInput, box, boxValues, button, maybeButton, text, maybeText, findAnyText, findButton, filledAlerts, typeCode, flush, advance, fakeClock, realClock } from '../test-utils/accountUi.js';

/**
 * account-and-devices-ui F4 / AC15, AC19, AC20, AC39, AC40, AC41, AC42 (tech-plan
 * §5.3) — the pending view, Restore (code step, errors, cooldown), a stored date
 * that is no longer trustworthy (D6 interim), and the post-purge notice (B12 vs
 * B11 by an in-memory marker). Clock: only `Date` is faked unless a test needs
 * the countdown timers.
 */

const NOW = Date.parse('2026-12-21T12:00:00.000Z');
const at = (ms) => new Date(NOW + ms).toISOString();
const pendingClient = (over = {}, account = {}) => makeFakeClient({ account: { deletionScheduledFor: at(5 * DAY), syncEnabled: true, ...account }, devices: [makeDevice()], ...over });
const slots = () => screen.getAllByRole('textbox', { name: /\d/ });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  realClock();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function startRestore(user, client) {
  renderWithBackend({ client });
  await screen.findByText(copy('account.pending.title'));
  await user.click(button('account.pending.restore'));
  await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) });
}

describe('the pending view (AC15, AC18, AC39)', () => {
  it('opening it refreshes once and shows the banner with the formatted date and no Devices request (every call but restore answers 403 during the grace)', async () => {
    const client = pendingClient();
    renderWithBackend({ client });
    expect(await screen.findByText(copy('account.pending.bodyDate', { date: fmtDate(at(5 * DAY)) }))).toBeInTheDocument();
    expect(client.getAccount).toHaveBeenCalledTimes(1);
    expect(client.listDevices).not.toHaveBeenCalled();
    expect(maybeButton('account.delete.action')).not.toBeInTheDocument();
    expect(button('account.pending.restore')).toBeEnabled();
  });

  it('a date only 1 h ahead is still pending', async () => {
    renderWithBackend({ client: pendingClient({}, { deletionScheduledFor: at(HOUR) }) });
    expect(await screen.findByText(copy('account.pending.bodyDate', { date: fmtDate(at(HOUR)) }))).toBeInTheDocument();
  });
});

describe('Restore (AC19)', () => {
  it('asks for a code at the ACCOUNT email, names that email, and a right code restores: banner gone, Devices, Sync and Delete are back', async () => {
    const user = userEvent.setup();
    const client = pendingClient();
    await startRestore(user, client);
    expect(client.requestCode).toHaveBeenCalledTimes(1);
    expect(client.requestCode).toHaveBeenCalledWith(EMAIL, 'es');
    expect(text('account.restore.sentTo', { email: EMAIL })).toBeInTheDocument();

    await typeCode(user, '000123');
    await user.click(button('account.code.verify'));
    expect((await findAnyText('account.restored')).length).toBeGreaterThan(0);
    expect(client.restoreAccount).toHaveBeenCalledTimes(1);
    expect(client.restoreAccount).toHaveBeenCalledWith('000123');
    expect(maybeText('account.pending.title')).not.toBeInTheDocument();
    expect(button('account.delete.action')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: new RegExp(copy('sync.title')) })).toBeInTheDocument();
    await waitFor(() => expect(client.listDevices).toHaveBeenCalledTimes(1));
  });

  it('Cancel on the code step returns to the banner with no further request and the focus on Restore', async () => {
    const user = userEvent.setup();
    const client = pendingClient();
    await startRestore(user, client);
    await user.click(button('common.cancel'));
    expect(button('account.pending.restore')).toHaveFocus();
    expect(client.requestCode).toHaveBeenCalledTimes(1);
    expect(client.restoreAccount).not.toHaveBeenCalled();
  });

  it('requesting the code is busy and does not double-send', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const client = pendingClient({ overrides: { requestCode: () => pending.promise } });
    renderWithBackend({ client });
    await screen.findByText(copy('account.pending.title'));
    await user.click(button('account.pending.restore'));
    const busy = button('account.pending.requesting');
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(client.requestCode).toHaveBeenCalledTimes(1);
    pending.resolve({ resendAfter: 180 });
  });

  it.each([
    ['provider_unavailable', 'account.error.providerUnavailable'],
    ['backend_unavailable', 'account.error.offline'],
    ['internal', 'account.error.generic'],
  ])('a failed code request (%s) shows "%s" in the banner and stays on the banner', async (code, key) => {
    const user = userEvent.setup();
    const client = pendingClient({
      overrides: {
        requestCode: async () => {
          throw backendError(code);
        },
      },
    });
    renderWithBackend({ client });
    await screen.findByText(copy('account.pending.title'));
    await user.click(button('account.pending.restore'));
    const message = await screen.findByText(copy(key));
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(button('account.pending.restore')).toBeEnabled();
    expect(screen.queryByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) })).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
  });

  it('invalid_code keeps the session and the form, shows the AC12 message (never "already deleted"), and the wrong-code counter is shared with sign-in', async () => {
    const user = userEvent.setup();
    const client = pendingClient({
      overrides: {
        restoreAccount: async () => {
          throw backendError('invalid_code');
        },
      },
    });
    await startRestore(user, client);
    await typeCode(user, '123456');
    const verifyOnce = async () => {
      await user.click(button('account.code.verify'));
      await findButton('account.code.verify');
    };
    await verifyOnce();
    expect(await screen.findByText(copy('account.error.invalidCode'))).toBeInTheDocument();
    expect(maybeText('account.notice.purged')).not.toBeInTheDocument();
    expect(boxValues().join('')).toBe('123456');
    expect(client.state.session).not.toBeNull();
    await verifyOnce();
    await verifyOnce();
    expect(await screen.findByText(copy('account.error.invalidCodeLimit'))).toBeInTheDocument();
    expect(maybeText('account.notice.purged')).not.toBeInTheDocument();
  });

  it('session_expired after Verify (the post-purge dead token) returns to signed out with the "account was deleted" notice — never as a wrong code', async () => {
    const user = userEvent.setup();
    const client = pendingClient().dieOn('restoreAccount');
    await startRestore(user, client);
    await typeCode(user, '123456');
    await user.click(button('account.code.verify'));
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.getByText(copy('account.notice.purged'))).toBeInTheDocument();
    expect(maybeText('account.error.invalidCode')).not.toBeInTheDocument();
    expect(maybeText('account.notice.sessionEnded')).not.toBeInTheDocument();
  });
});

describe('Restore, rate limits and cooldown (AC19, AC42) — countdown timers faked', () => {
  beforeEach(() => {
    vi.useRealTimers();
    fakeClock({ now: NOW });
  });

  it('a throttled code request (the sign-in code was just used; a new request waits) disables Restore and shows the time left in the banner, static; at 0 Restore is enabled with one polite announcement', async () => {
    const user = userEvent.setup({ delay: null });
    const client = pendingClient({
      overrides: {
        requestCode: async () => {
          throw backendError('rate_limited', { retryAfter: 150 });
        },
      },
    });
    renderWithBackend({ client });
    await flush();
    await user.click(button('account.pending.restore'));
    await flush();
    const caption = text('account.pending.cooldown', { time: clock(150) });
    expect(caption.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    expect(button('account.pending.restore')).toBeDisabled();
    await advance(149_000);
    expect(button('account.pending.restore')).toBeDisabled();
    await advance(1_000);
    expect(button('account.pending.restore')).toBeEnabled();
    expect(
      screen
        .getAllByRole('status')
        .map((el) => el.textContent)
        .join(' | ')
    ).toContain(copy('account.code.resendReady'));
  });

  it('a throttle above 900 s says "try again later" and Restore stays disabled', async () => {
    const user = userEvent.setup({ delay: null });
    const client = pendingClient({
      overrides: {
        requestCode: async () => {
          throw backendError('rate_limited', { retryAfter: 7200 });
        },
      },
    });
    renderWithBackend({ client });
    await flush();
    await user.click(button('account.pending.restore'));
    await flush();
    expect(text('account.code.later')).toBeInTheDocument();
    expect(button('account.pending.restore')).toBeDisabled();
    await advance(8_000_000);
    expect(button('account.pending.restore')).toBeDisabled();
  });

  it('rate_limited on the restore VERIFY lands in the code step\'s own alert, keeps the digits and locks Verify until the time is up', async () => {
    const user = userEvent.setup({ delay: null });
    const client = pendingClient({
      overrides: {
        restoreAccount: async () => {
          throw backendError('rate_limited', { retryAfter: 120 });
        },
      },
    });
    renderWithBackend({ client });
    await flush();
    await user.click(button('account.pending.restore'));
    await flush();
    await typeCode(user, '482019');
    await user.click(button('account.code.verify'));
    await flush();
    const message = text('account.error.rateLimited', { time: copy('account.time.minutes', { n: 2 }) });
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(boxValues().join('')).toBe('482019');
    expect(button('account.code.verify')).toBeDisabled();
    await advance(120_000);
    expect(button('account.code.verify')).toBeEnabled();
  });
});

describe('a stored date that is not trustworthy on /account (AC39, D6, SF14)', () => {
  const stale = () => at(-25 * HOUR);

  it('shows "Comprobando tu cuenta…" and none of Sync, Devices or Delete while the ONE refresh runs; then the normal signed-in view', async () => {
    const gate = deferred();
    const client = makeFakeClient({ account: { deletionScheduledFor: stale(), syncEnabled: true }, overrides: { getAccount: () => gate.promise } });
    renderWithBackend({ client });
    expect(await screen.findByText(copy('account.checking'))).toBeInTheDocument();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: new RegExp(copy('sync.title')) })).not.toBeInTheDocument();
    expect(maybeText('devices.title')).not.toBeInTheDocument();
    expect(maybeButton('account.delete.action')).not.toBeInTheDocument();
    expect(maybeText('account.pending.title')).not.toBeInTheDocument();
    expect(client.listDevices).not.toHaveBeenCalled();

    const fresh = { ...client.state.server };
    delete fresh.deletionScheduledFor;
    client.state.session = { ...client.state.session, account: fresh };
    gate.resolve(fresh);
    expect(await screen.findByRole('group', { name: new RegExp(copy('sync.title')) })).toBeInTheDocument();
    expect(button('account.delete.action')).toBeInTheDocument();
    expect(maybeText('account.checking')).not.toBeInTheDocument();
    expect(maybeText('account.pending.title')).not.toBeInTheDocument();
    expect(client.getAccount).toHaveBeenCalledTimes(1);
  });

  it('offline: the stored email and the "could not refresh" line, never a pending banner built from the stale date', async () => {
    const client = makeFakeClient({
      account: { deletionScheduledFor: stale() },
      overrides: {
        getAccount: async () => {
          throw backendError('backend_unavailable');
        },
      },
    });
    renderWithBackend({ client });
    expect(await screen.findByText(copy('account.refreshFailed'))).toBeInTheDocument();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(maybeText('account.pending.title')).not.toBeInTheDocument();
    expect(screen.queryByText(fmtDate(stale()), { exact: false })).not.toBeInTheDocument();
  });
});

describe('after the purge: B12 "account deleted" vs B11 "session ended" (AC40, SF13)', () => {
  it('a pending session whose token is dead when /account opens shows the deleted-account notice with the new-account warning', async () => {
    renderWithBackend({ client: pendingClient().dieOn('getAccount') });
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.getByText(copy('account.notice.purged'))).toBeInTheDocument();
    expect(maybeText('account.notice.sessionEnded')).not.toBeInTheDocument();
  });

  it('SF13 (spec R3): a STALE stored date is itself the evidence — after a reload past the purge the dead token also shows the deleted-account notice', async () => {
    const client = makeFakeClient({ account: { deletionScheduledFor: at(-30 * HOUR) } }).dieOn('getAccount');
    renderWithBackend({ client });
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.getByText(copy('account.notice.purged'))).toBeInTheDocument();
  });

  it('an ordinary (never pending) session that dies shows the generic line, not the deleted-account notice', async () => {
    renderWithBackend({ client: makeFakeClient({ account: {} }).dieOn('getAccount') });
    expect(await screen.findByText(copy('account.notice.sessionEnded'))).toBeInTheDocument();
    expect(maybeText('account.notice.purged')).not.toBeInTheDocument();
  });

  it('a session that ended in the SETTINGS row refresh leaves the notice for the next time the email step opens', async () => {
    const user = userEvent.setup();
    const client = makeFakeClient({ account: { deletionScheduledFor: at(-25 * HOUR) } }).dieOn('getAccount');
    renderWithBackend({ client, entries: ['/settings'] });
    const row = await screen.findByRole('button', { name: new RegExp(copy('settings.account.title')) });
    await waitFor(() => expect(row).toHaveTextContent(copy('settings.account.signedOut')));
    await user.click(row);
    expect(await screen.findByLabelText(copy('account.email.label'))).toBeInTheDocument();
    expect(screen.getByText(copy('account.notice.purged'))).toBeInTheDocument();
  });

  it('the notice is cleared by the first Send code and the code step opens as usual', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: pendingClient().dieOn('getAccount') });
    await screen.findByText(copy('account.notice.purged'));
    await user.type(emailInput(), EMAIL);
    await user.click(button('account.email.send'));
    await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) });
    expect(maybeText('account.notice.purged')).not.toBeInTheDocument();
    expect(box(1)).toBeInTheDocument();
    expect(filledAlerts()).toEqual([]);
    expect(slots()).toHaveLength(6);
  });
});
