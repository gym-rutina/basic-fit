import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocalBackend } from '../lib/backend/LocalBackend.js';
import { renderWithBackend, pathnameNow } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, backendError, deferred, makeSession, EMAIL, TOKEN, SERVER_MESSAGE, DAY } from '../test-utils/fakeBackend.js';
import { copy, disclaimerKeys } from '../test-utils/copy.js';
import {
  emailInput,
  box,
  boxValues,
  button,
  maybeButton,
  findButton,
  text,
  maybeText,
  findAnyText,
  filledAlerts,
  resendInPattern,
  sendCode,
  reachCodeStep,
  typeCode,
} from '../test-utils/accountUi.js';

/**
 * account-and-devices-ui F1 / AC6, AC8–AC14, AC28, AC41, AC43 (tech-plan §5.2) —
 * signed out: the email step, the code step, Verify, and every error of
 * `requestCode` / `signInWithCode`, through an injected fake BackendClient.
 * Time-dependent behaviour (countdowns, rate-limit locks) is in
 * AccountScreen.timers.test.jsx.
 */

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const signedOut = (over = {}) => makeFakeClient({ account: null, ...over });

describe('/account with no backend (AC6)', () => {
  it('lands on /settings, makes no request and writes nothing', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderWithBackend({ client: new LocalBackend(), entries: ['/account'] });
    await waitFor(() => expect(pathnameNow()).toBe('/settings'));
    expect(screen.getByRole('heading', { level: 1, name: copy('settings.title') })).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem.mock.calls.map(([k]) => String(k)).filter((k) => /session|tenant|backend|token|account|device|sync/i.test(k))).toEqual([]);
  });
});

describe('email step (AC8)', () => {
  it('shows the unofficial notice, the create-if-none caption and the what-we-store note before any request', () => {
    const client = signedOut();
    renderWithBackend({ client });
    const keys = disclaimerKeys();
    expect(keys.length, 'the unofficial-disclaimer feature has not landed its key (D27, OQ10): this feature cannot build').toBeGreaterThan(0);
    expect(keys.some((k) => screen.queryByText(copy(k)))).toBe(true);
    expect(text('account.email.createsHint')).toBeInTheDocument();
    expect(text('account.privacy.body')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: copy('account.title') })).toBeInTheDocument();
    expect(client.requestCode).not.toHaveBeenCalled();
  });

  it('orders the notice first, then the email field and Send code, then (below the button) the what-we-store note', () => {
    renderWithBackend({ client: signedOut() });
    const notice = disclaimerKeys().map((k) => screen.queryByText(copy(k))).find(Boolean);
    const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(notice, emailInput())).toBe(true);
    expect(follows(emailInput(), button('account.email.send'))).toBe(true);
    expect(follows(button('account.email.send'), text('account.privacy.body'))).toBe(true);
  });

  it('the email field is a labelled type=email input described by the create-if-none caption, with no autofocus', () => {
    renderWithBackend({ client: signedOut() });
    const input = emailInput();
    expect(input).toHaveAttribute('type', 'email');
    expect(input).toHaveAttribute('autocomplete', 'email');
    expect(input).toHaveAttribute('autocapitalize', 'none');
    expect(input).not.toHaveFocus();
    const describedBy = (input.getAttribute('aria-describedby') || '').split(/\s+/).map((id) => document.getElementById(id));
    expect(describedBy.some((el) => el && el.textContent.includes(copy('account.email.createsHint')))).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['without @', 'ana.example.com'],
  ])('an email that is %s sends nothing and shows an inline hint on the field', async (_name, value) => {
    const user = userEvent.setup();
    const client = signedOut();
    renderWithBackend({ client });
    if (value) await user.type(emailInput(), value);
    await user.click(button('account.email.send'));
    expect(client.requestCode).not.toHaveBeenCalled();
    expect(text('account.email.hintInvalid')).toBeInTheDocument();
    expect(emailInput()).toHaveAttribute('aria-invalid', 'true');
  });

  it('trims the address and sends the UI locale', async () => {
    const user = userEvent.setup();
    const client = signedOut();
    renderWithBackend({ client, locale: 'en' });
    await user.type(screen.getByLabelText(copy('account.email.label', undefined, 'en')), `  ${EMAIL}  `);
    await user.click(screen.getByRole('button', { name: copy('account.email.send', undefined, 'en') }));
    expect(client.requestCode).toHaveBeenCalledTimes(1);
    expect(client.requestCode).toHaveBeenCalledWith(EMAIL, 'en');
  });

  it('while the request is pending Send is disabled and busy, the field is read-only, and a second tap sends nothing', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const client = signedOut({ overrides: { requestCode: () => pending.promise } });
    renderWithBackend({ client });
    await user.type(emailInput(), EMAIL);
    await user.click(button('account.email.send'));
    const busy = button('account.email.sending');
    expect(busy).toBeDisabled();
    expect(emailInput()).toHaveAttribute('readonly');
    await user.click(busy);
    expect(client.requestCode).toHaveBeenCalledTimes(1);
    pending.resolve({ resendAfter: 180 });
    expect(await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) })).toBeInTheDocument();
  });

  it.each([
    ['rate_limited', { retryAfter: 45 }, () => copy('account.error.rateLimited', { time: copy('common.secondsFull', { n: 45 }) })],
    ['rate_limited', { retryAfter: 300 }, () => copy('account.error.rateLimited', { time: copy('account.time.minutes', { n: 5 }) })],
    ['rate_limited', { retryAfter: 3600 }, () => copy('account.code.later')],
    ['rate_limited', undefined, () => copy('account.error.rateLimitedGeneric')],
    ['provider_unavailable', undefined, () => copy('account.error.providerUnavailable')],
    ['backend_unavailable', undefined, () => copy('account.error.offline')],
    ['invalid_request', undefined, () => copy('account.error.invalidRequest')],
    ['internal', undefined, () => copy('account.error.generic')],
  ])('requestCode %s %j → the matching message in an alert; the server message is never shown; the form stays usable', async (code, details, expected) => {
    const user = userEvent.setup();
    const client = signedOut({
      overrides: {
        requestCode: async () => {
          throw backendError(code, details);
        },
      },
    });
    renderWithBackend({ client });
    await sendCode(user);
    const message = await screen.findByText(expected());
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
    expect(emailInput()).toHaveValue(EMAIL);
    expect(button('account.email.send')).toBeEnabled();
    expect(screen.queryByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) })).not.toBeInTheDocument();
  });
});

describe('code step (AC9, AC10, AC14)', () => {
  it('shows the sent-to line, six empty boxes with box 1 focused, Verify disabled, a disabled Resend with the time left, and Change email', async () => {
    const user = userEvent.setup();
    const client = signedOut();
    renderWithBackend({ client });
    await reachCodeStep(user);
    expect(client.requestCode).toHaveBeenCalledWith(EMAIL, 'es');
    expect(screen.getByRole('group', { name: copy('account.code.heading') })).toBeInTheDocument();
    expect(text('account.code.sentTo', { email: EMAIL })).toBeInTheDocument();
    expect(boxValues()).toEqual(['', '', '', '', '', '']);
    expect(box(1)).toHaveFocus();
    expect(button('account.code.verify')).toBeDisabled();
    const resend = screen.getByRole('button', { name: resendInPattern() });
    expect(resend).toBeDisabled();
    expect(button('account.code.changeEmail')).toBeEnabled();
    expect(screen.queryByLabelText(copy('account.email.label'))).not.toBeInTheDocument();
  });

  it('the countdown is plain text, never a per-second live region', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut() });
    await reachCodeStep(user);
    const resend = screen.getByRole('button', { name: resendInPattern() });
    expect(resend.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });

  it('only the be locale says the email arrives in English', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut(), locale: 'be' });
    await user.type(screen.getByLabelText(copy('account.email.label', undefined, 'be')), EMAIL);
    await user.click(screen.getByRole('button', { name: copy('account.email.send', undefined, 'be') }));
    expect(await screen.findByText(copy('account.code.beHint', undefined, 'be'))).toBeInTheDocument();
  });

  it('the other locales do not show the be hint', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut(), locale: 'fr' });
    await user.type(screen.getByLabelText(copy('account.email.label', undefined, 'fr')), EMAIL);
    await user.click(screen.getByRole('button', { name: copy('account.email.send', undefined, 'fr') }));
    await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }, 'fr') });
    expect(screen.queryByText(copy('account.code.beHint', undefined, 'be'))).not.toBeInTheDocument();
    expect(screen.queryByText(copy('account.code.beHint', undefined, 'fr'))).not.toBeInTheDocument();
  });

  it('Verify is enabled only at six digits and nothing is submitted by typing the sixth (D22)', async () => {
    const user = userEvent.setup();
    const client = signedOut();
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '48201');
    expect(button('account.code.verify')).toBeDisabled();
    await user.keyboard('9');
    expect(button('account.code.verify')).toBeEnabled();
    expect(client.signInWithCode).not.toHaveBeenCalled();
  });

  it('Verify sends the email and the six digits as a STRING, zeros kept', async () => {
    const user = userEvent.setup();
    const client = signedOut();
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '000123');
    await user.click(button('account.code.verify'));
    expect(client.signInWithCode).toHaveBeenCalledTimes(1);
    expect(client.signInWithCode).toHaveBeenCalledWith(EMAIL, '000123');
  });

  it('while verifying: boxes read-only, Verify busy and disabled, Resend and Change email disabled, no second request', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const client = signedOut({ overrides: { signInWithCode: () => pending.promise } });
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    await user.click(button('account.code.verify'));
    const busy = button('account.code.verifying');
    expect(busy).toBeDisabled();
    for (let n = 1; n <= 6; n += 1) expect(box(n)).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: resendInPattern() })).toBeDisabled();
    expect(button('account.code.changeEmail')).toBeDisabled();
    await user.click(busy);
    expect(client.signInWithCode).toHaveBeenCalledTimes(1);
    pending.resolve({ session: makeSession(), created: false });
  });

  it('Change email returns to the email step with the address kept, the code gone and the focus on the field', async () => {
    const user = userEvent.setup();
    const client = signedOut();
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '123');
    await user.click(button('account.code.changeEmail'));
    expect(emailInput()).toHaveValue(EMAIL);
    expect(emailInput()).toHaveFocus();
    expect(screen.queryByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) })).not.toBeInTheDocument();
    await user.click(button('account.email.send'));
    await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) });
    expect(boxValues()).toEqual(['', '', '', '', '', '']);
  });
});

describe('sign-in result (AC11, AC20, AC26)', () => {
  it('created: true shows "Cuenta creada" once the signed-in view replaces the form', async () => {
    const user = userEvent.setup();
    const client = signedOut({
      overrides: {
        signInWithCode: async (email) => {
          client.state.session = makeSession({ email });
          return { session: client.state.session, created: true };
        },
      },
    });
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    await user.click(button('account.code.verify'));
    expect((await findAnyText('account.created')).length).toBeGreaterThan(0);
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(button('account.signOut')).toBeInTheDocument();
    expect(screen.queryByLabelText(copy('account.email.label'))).not.toBeInTheDocument();
  });

  it('created: false shows "Sesión iniciada"', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut() });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    await user.click(button('account.code.verify'));
    expect((await findAnyText('account.signedIn')).length).toBeGreaterThan(0);
    expect(maybeText('account.created')).not.toBeInTheDocument();
  });

  it('a sign-in whose session carries deletionScheduledFor lands on the pending view, not the normal signed-in view (AC20)', async () => {
    const user = userEvent.setup();
    const client = signedOut();
    client.state.server.deletionScheduledFor = new Date(Date.now() + 5 * DAY).toISOString();
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    await user.click(button('account.code.verify'));
    expect(await screen.findByText(copy('account.pending.title'))).toBeInTheDocument();
    expect(maybeButton('account.pending.restore')).toBeInTheDocument();
    expect(maybeButton('account.delete.action')).not.toBeInTheDocument();
  });
});

describe('invalid_code (AC12, AC41 — counter in React state)', () => {
  const wrongCodeClient = () =>
    signedOut({
      overrides: {
        signInWithCode: async () => {
          throw backendError('invalid_code');
        },
      },
    });

  async function verifyOnce(user) {
    await user.click(button('account.code.verify'));
    await findButton('account.code.verify'); // back from busy
  }

  it('ONE message naming every cause, in an alert; digits kept, all boxes invalid, focus on box 1 selected, session untouched', async () => {
    const user = userEvent.setup();
    const client = wrongCodeClient();
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    await verifyOnce(user);

    const message = await screen.findByText(copy('account.error.invalidCode'));
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
    expect(boxValues().join('')).toBe('123456');
    for (let n = 1; n <= 6; n += 1) expect(box(n)).toHaveAttribute('aria-invalid', 'true');
    expect(box(1)).toHaveFocus();
    expect(box(1).selectionStart).toBe(0);
    expect(box(1).selectionEnd).toBe(1);
    expect(client.signOut).not.toHaveBeenCalled();
    // never "already deleted", never a count of attempts left
    expect(maybeText('account.notice.purged')).not.toBeInTheDocument();
    expect(maybeText('account.error.invalidCodeLimit')).not.toBeInTheDocument();
  });

  it('Resend is in the same cluster, never hidden, and described by the message', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: wrongCodeClient() });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    await verifyOnce(user);
    await screen.findByText(copy('account.error.invalidCode'));
    const resend = screen.getByRole('button', { name: resendInPattern() });
    const targets = (resend.getAttribute('aria-describedby') || '').split(/\s+/).map((id) => document.getElementById(id));
    expect(targets.some((el) => el && el.textContent.includes(copy('account.error.invalidCode')))).toBe(true);
    expect(screen.getAllByRole('button', { name: new RegExp(`^${copy('account.code.resend')}`) })).toHaveLength(1);
  });

  it('1st and 2nd wrong code show the message only; 3rd and 4th add "a code stops working after five wrong tries"; 5th says the code is used up and locks Verify', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: wrongCodeClient() });
    await reachCodeStep(user);
    await typeCode(user, '123456');

    await verifyOnce(user);
    await verifyOnce(user);
    expect(await screen.findByText(copy('account.error.invalidCode'))).toBeInTheDocument();
    expect(maybeText('account.error.invalidCodeLimit')).not.toBeInTheDocument();

    await verifyOnce(user);
    expect(await screen.findByText(copy('account.error.invalidCodeLimit'))).toBeInTheDocument();
    expect(text('account.error.invalidCode')).toBeInTheDocument();
    await verifyOnce(user);
    expect(text('account.error.invalidCodeLimit')).toBeInTheDocument();
    expect(text('account.error.invalidCode')).toBeInTheDocument();

    await verifyOnce(user);
    expect(await screen.findByText(copy('account.error.codeUsedUp'))).toBeInTheDocument();
    expect(maybeText('account.error.invalidCode')).not.toBeInTheDocument();
    expect(boxValues()).toEqual(['', '', '', '', '', '']);
    for (let n = 1; n <= 6; n += 1) expect(box(n)).toHaveAttribute('readonly');
    expect(button('account.code.verify')).toBeDisabled();
    expect(box(1)).toHaveFocus();
    expect(screen.getByRole('button', { name: new RegExp(`^${copy('account.code.resend')}`) })).toBeInTheDocument();
  });

  it('never shows a number of attempts left', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: wrongCodeClient() });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    for (let i = 0; i < 4; i += 1) {
      await verifyOnce(user);
      expect(filledAlerts().map((el) => el.textContent).join(' ')).not.toMatch(/\b[1-5]\b.*(intento|restan|quedan)|(intento|restan|quedan).*\b[1-5]\b/i);
    }
  });

  it('Change email resets the counter: after a new code the first wrong answer shows only the base message', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: wrongCodeClient() });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    for (let i = 0; i < 3; i += 1) await verifyOnce(user);
    expect(await screen.findByText(copy('account.error.invalidCodeLimit'))).toBeInTheDocument();
    await user.click(button('account.code.changeEmail'));
    await user.click(button('account.email.send'));
    await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) });
    await typeCode(user, '654321');
    await verifyOnce(user);
    expect(await screen.findByText(copy('account.error.invalidCode'))).toBeInTheDocument();
    expect(maybeText('account.error.invalidCodeLimit')).not.toBeInTheDocument();
  });

  it.each([
    ['provider_unavailable', 'account.error.providerUnavailable'],
    ['backend_unavailable', 'account.error.offline'],
    ['internal', 'account.error.generic'],
  ])('%s on Verify → "%s", digits kept, still on the code step', async (code, key) => {
    const user = userEvent.setup();
    const client = signedOut({
      overrides: {
        signInWithCode: async () => {
          throw backendError(code);
        },
      },
    });
    renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '123456');
    await user.click(button('account.code.verify'));
    const message = await screen.findByText(copy(key));
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(boxValues().join('')).toBe('123456');
    expect(screen.queryByText(new RegExp(SERVER_MESSAGE))).not.toBeInTheDocument();
  });
});

describe('the code step is held in React state only (AC28, AC43, D26)', () => {
  it('unmounting after the code step and mounting again lands on an empty email step', async () => {
    const user = userEvent.setup();
    const client = signedOut();
    const first = renderWithBackend({ client });
    await reachCodeStep(user);
    await typeCode(user, '123');
    first.unmount();
    renderWithBackend({ client });
    expect(emailInput()).toHaveValue('');
    expect(screen.queryByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) })).not.toBeInTheDocument();
  });

  it('a whole sign-in writes nothing to storage and logs neither the email, the code nor the token', async () => {
    const user = userEvent.setup();
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderWithBackend({ client: signedOut() });
    await reachCodeStep(user);
    await typeCode(user, '482019');
    await user.click(button('account.code.verify'));
    await findAnyText('account.signedIn');
    expect(setItem).not.toHaveBeenCalled();
    const logged = spies.flatMap((s) => s.mock.calls.flat().map(String)).join('\n');
    for (const secret of [EMAIL, '482019', TOKEN]) expect(logged).not.toContain(secret);
    expect(document.body.textContent).not.toContain(TOKEN);
    expect(screen.queryByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) })).not.toBeInTheDocument();
  });
});
