import { screen, act } from '@testing-library/react';
import { vi } from 'vitest';
import { copy } from './copy.js';
import { EMAIL } from './fakeBackend.js';

/**
 * account-and-devices-ui — shared queries and flows for the AccountScreen tests
 * (tech-plan §6). Copy is looked up by catalog key (copy.js); nothing here
 * retypes a sentence.
 */

export const emailInput = () => screen.getByLabelText(copy('account.email.label'));
export const box = (n) => screen.getByRole('textbox', { name: copy('account.code.digit', { n, total: 6 }) });
export const boxValues = () => [1, 2, 3, 4, 5, 6].map((n) => box(n).value);

export const button = (key, params) => screen.getByRole('button', { name: copy(key, params) });
export const maybeButton = (key, params) => screen.queryByRole('button', { name: copy(key, params) });
export const findButton = (key, params) => screen.findByRole('button', { name: copy(key, params) });

export const text = (key, params) => screen.getByText(copy(key, params));
export const maybeText = (key, params) => screen.queryByText(copy(key, params));
/** The catalog sentence is on screen at least once (a success line and the polite status may both carry it). */
export const findAnyText = (key, params) => screen.findAllByText(copy(key, params));

/** Alert regions that currently hold text (a persistent empty `role=alert` slot is fine and takes no space). */
export const filledAlerts = () => screen.queryAllByRole('alert').filter((el) => el.textContent.trim() !== '');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Reenviar código en m:ss" with any countdown value. */
export const resendInPattern = () => new RegExp(`^${escapeRe(copy('account.code.resendIn', { time: '@@' })).replace('@@', '\\d+:\\d\\d')}$`);

export async function sendCode(user, email = EMAIL) {
  await user.type(emailInput(), email);
  await user.click(button('account.email.send'));
}

/** Real timers: email step → code step. */
export async function reachCodeStep(user, email = EMAIL) {
  await sendCode(user, email);
  await screen.findByRole('textbox', { name: copy('account.code.digit', { n: 1, total: 6 }) });
}

export async function typeCode(user, digits) {
  await user.click(box(1));
  await user.keyboard(digits);
}

/** Fake timers: flush promises and effects without moving the clock; or move it. */
export const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
export const advance = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

/**
 * Fully faked clock for countdown tests. Testing Library only drains its own
 * `setTimeout(0)` after an async util when it detects fake timers through a
 * `jest` global, so under vitest the shim below is REQUIRED: without it every
 * `await user.click(...)` hangs until the test times out.
 */
export function fakeClock({ now } = {}) {
  globalThis.jest = { advanceTimersByTime: (ms) => vi.advanceTimersByTime(ms) };
  vi.useFakeTimers({ now });
}
export function realClock() {
  vi.useRealTimers();
  delete globalThis.jest;
}
