/** How a wait the server asks for is shown (account-and-devices-ui D9, AC13, AC42). */

/** Above this the UI says "try again later" instead of counting down. */
export const LONG_WAIT_SECONDS = 900;

/**
 * @param {unknown} seconds  `resendAfter` or retryAfterSeconds(err)
 * @returns {{ kind: 'countdown', seconds: number } | { kind: 'later' } | { kind: 'unknown' }}
 */
export function classifyWait(seconds) {
  if (typeof seconds !== 'number' || !(seconds >= 0)) return { kind: 'unknown' };
  return seconds > LONG_WAIT_SECONDS ? { kind: 'later' } : { kind: 'countdown', seconds };
}

/** `m:ss` for the live countdowns. */
export function formatClock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
