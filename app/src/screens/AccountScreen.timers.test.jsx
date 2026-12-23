import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithBackend } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, backendError, EMAIL } from '../test-utils/fakeBackend.js';
import { copy, clock } from '../test-utils/copy.js';
import { emailInput, box, boxValues, button, maybeButton, text, maybeText, filledAlerts, resendInPattern, sendCode, typeCode, flush, advance, fakeClock, realClock } from '../test-utils/accountUi.js';

/**
 * account-and-devices-ui AC9, AC12, AC13, AC41, AC42 (tech-plan §5.2) — everything
 * on the code step that depends on the clock: the 180 s resend countdown, a
 * throttled Resend, a throttled VERIFY (its own lock, separate from the resend
 * timer), and the reset of the wrong-code counter by a new code. Fake timers; the
 * countdown text is plain `m:ss`, never a per-second live region.
 */

const T0 = Date.parse('2026-12-21T12:00:00.000Z');

beforeEach(() => {
  localStorage.clear();
  fakeClock({ now: T0 });
});
afterEach(() => {
  realClock();
  vi.restoreAllMocks();
  localStorage.clear();
});

const statuses = () =>
  screen
    .queryAllByRole('status')
    .map((el) => el.textContent)
    .join(' | ');

async function openCodeStep(client = makeFakeClient({ account: null })) {
  const user = userEvent.setup({ delay: null });
  renderWithBackend({ client });
  await sendCode(user);
  await flush();
  return { user, client };
}

const resendBtn = (time) => screen.getByRole('button', { name: copy('account.code.resendIn', { time }) });

describe('resend countdown (AC9, AC13)', () => {
  it('counts down from resendAfter, enables Resend at 0 with one polite announcement, and a resend restarts everything', async () => {
    const { user, client } = await openCodeStep();
    expect(resendBtn('3:00')).toBeDisabled();

    await advance(29_000);
    expect(resendBtn('2:31')).toBeDisabled();
    expect(statuses()).not.toContain(copy('account.code.resendReady'));

    await advance(150_000); // 179 s
    expect(statuses()).not.toContain(copy('account.code.resendReady'));
    await advance(1_000); // 180 s
    const resend = button('account.code.resend');
    expect(resend).toBeEnabled();
    expect(statuses()).toContain(copy('account.code.resendReady'));

    await typeCode(user, '123');
    await user.click(resend);
    await flush();
    expect(client.requestCode).toHaveBeenCalledTimes(2);
    expect(client.requestCode).toHaveBeenLastCalledWith(EMAIL, 'es');
    expect(statuses()).toContain(copy('account.code.resent'));
    expect(boxValues()).toEqual(['', '', '', '', '', '']);
    expect(box(1)).toHaveFocus();
    expect(resendBtn('3:00')).toBeDisabled();
  });

  it('Resend answered with rate_limited ≤ 900 s stays disabled with the time the server asked for, and says so', async () => {
    const { user, client } = await openCodeStep();
    await advance(180_000);
    client.requestCode.mockRejectedValueOnce(backendError('rate_limited', { retryAfter: 120 }));
    await user.click(button('account.code.resend'));
    await flush();
    expect(resendBtn('2:00')).toBeDisabled();
    expect(text('account.error.rateLimited', { time: copy('account.time.minutes', { n: 2 }) }).closest('[role="alert"]')).not.toBeNull();
    await advance(120_000);
    expect(button('account.code.resend')).toBeEnabled();
  });

  it('Resend answered with rate_limited > 900 s shows "try again later": no countdown, disabled, and it stays so', async () => {
    const { user, client } = await openCodeStep();
    await advance(180_000);
    client.requestCode.mockRejectedValueOnce(backendError('rate_limited', { retryAfter: 3600 }));
    await user.click(button('account.code.resend'));
    await flush();
    expect(button('account.code.resend')).toBeDisabled();
    expect(text('account.code.later')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: resendInPattern() })).not.toBeInTheDocument();
    await advance(4_000_000);
    expect(button('account.code.resend')).toBeDisabled();
  });

  it('Resend never offers a request the contract would refuse: it is disabled for the whole countdown after an invalid code', async () => {
    const client = makeFakeClient({
      account: null,
      overrides: {
        signInWithCode: async () => {
          throw backendError('invalid_code');
        },
      },
    });
    const { user } = await openCodeStep(client);
    await typeCode(user, '123456');
    await user.click(button('account.code.verify'));
    await flush();
    expect(text('account.error.invalidCode')).toBeInTheDocument();
    await advance(60_000);
    expect(resendBtn(clock(120))).toBeDisabled();
    expect(client.requestCode).toHaveBeenCalledTimes(1);
  });
});

describe('a throttled Verify (AC42: its own lock, its own slot)', () => {
  async function throttledVerify(retryAfter, { waitBeforeVerify = 10_000 } = {}) {
    const client = makeFakeClient({
      account: null,
      overrides: {
        signInWithCode: async () => {
          throw backendError('rate_limited', retryAfter === undefined ? undefined : { retryAfter });
        },
      },
    });
    const { user } = await openCodeStep(client);
    await advance(waitBeforeVerify);
    await typeCode(user, '482019');
    await user.click(button('account.code.verify'));
    await flush();
    return { user, client };
  }

  it('≤ 900 s: the message sits in the code step\'s alert under the boxes, digits are kept, Verify is locked, and the text is static', async () => {
    const { client } = await throttledVerify(120);
    const message = text('account.error.rateLimited', { time: copy('account.time.minutes', { n: 2 }) });
    expect(message.closest('[role="alert"]')).not.toBeNull();
    const group = box(6).closest('[role="group"]');
    expect(Boolean(group.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(boxValues().join('')).toBe('482019');
    expect(button('account.code.verify')).toBeDisabled();
    expect(client.signInWithCode).toHaveBeenCalledTimes(1);
    await advance(30_000);
    expect(text('account.error.rateLimited', { time: copy('account.time.minutes', { n: 2 }) })).toBeInTheDocument();
    expect(button('account.code.verify')).toBeDisabled();
    expect(button('account.code.changeEmail')).toBeEnabled();
  });

  it('≤ 900 s: at 0 the countdown re-enables VERIFY only (one polite announcement) while Resend keeps its own timer', async () => {
    await throttledVerify(120); // verified at t = 10 s → unlock at 130 s
    await advance(119_000);
    expect(button('account.code.verify')).toBeDisabled();
    expect(statuses()).not.toContain(copy('account.code.verifyReady'));
    await advance(1_000); // t = 130 s
    expect(button('account.code.verify')).toBeEnabled();
    expect(statuses()).toContain(copy('account.code.verifyReady'));
    expect(resendBtn(clock(50))).toBeDisabled();
  });

  it('> 900 s: "try again later", Verify stays locked for good, Change email is the way out and Resend is on its own timer', async () => {
    await throttledVerify(3600);
    expect(text('account.code.later').closest('[role="alert"]')).not.toBeNull();
    expect(button('account.code.verify')).toBeDisabled();
    await advance(4_000_000);
    expect(button('account.code.verify')).toBeDisabled();
    expect(button('account.code.changeEmail')).toBeEnabled();
    expect(button('account.code.resend')).toBeEnabled();
  });

  it('no usable retryAfter (null): the generic line shows and Verify stays ENABLED (there is no time to count)', async () => {
    await throttledVerify(undefined);
    expect(text('account.error.rateLimitedGeneric').closest('[role="alert"]')).not.toBeNull();
    expect(button('account.code.verify')).toBeEnabled();
    expect(boxValues().join('')).toBe('482019');
  });

  it('the email step never shows a Verify error', async () => {
    const { user } = await throttledVerify(120);
    await user.click(button('account.code.changeEmail'));
    expect(emailInput()).toBeInTheDocument();
    expect(filledAlerts()).toEqual([]);
  });
});

describe('a used-up code (AC41)', () => {
  it('after the 5th wrong code a new code (Resend at 0) resets the counter: boxes editable and empty, no leftover message, Verify usable', async () => {
    const client = makeFakeClient({
      account: null,
      overrides: {
        signInWithCode: async () => {
          throw backendError('invalid_code');
        },
      },
    });
    const { user } = await openCodeStep(client);
    await typeCode(user, '123456');
    for (let i = 0; i < 5; i += 1) {
      await user.click(button('account.code.verify'));
      await flush();
    }
    expect(text('account.error.codeUsedUp')).toBeInTheDocument();
    expect(button('account.code.verify')).toBeDisabled();

    await advance(180_000);
    await user.click(button('account.code.resend'));
    await flush();
    expect(maybeText('account.error.codeUsedUp')).not.toBeInTheDocument();
    expect(maybeText('account.error.invalidCode')).not.toBeInTheDocument();
    for (let n = 1; n <= 6; n += 1) expect(box(n)).not.toHaveAttribute('readonly');
    expect(boxValues()).toEqual(['', '', '', '', '', '']);
    await typeCode(user, '654321');
    expect(button('account.code.verify')).toBeEnabled();
    expect(maybeButton('account.code.verifying')).not.toBeInTheDocument();
  });
});
