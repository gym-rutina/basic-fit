import { describe, it, expect } from 'vitest';
import { classifyWait, formatClock, LONG_WAIT_SECONDS } from './waitTime.js';

/**
 * account-and-devices-ui AC13 / D9 / AC42 — a wait the server asks for is shown
 * as a countdown up to 900 s, as "try again later" above it, and as "no usable
 * number" when `retryAfter` is null (a throttled Verify then stays enabled,
 * UX UQ9/SF16). Shared by Send, Resend, Verify and the restore request.
 */

describe('classifyWait', () => {
  it('the threshold is 900 s', () => {
    expect(LONG_WAIT_SECONDS).toBe(900);
  });

  it('up to and including 900 s is a countdown carrying the seconds', () => {
    expect(classifyWait(0)).toEqual({ kind: 'countdown', seconds: 0 });
    expect(classifyWait(45)).toEqual({ kind: 'countdown', seconds: 45 });
    expect(classifyWait(900)).toEqual({ kind: 'countdown', seconds: 900 });
  });

  it('above 900 s is "later": no countdown, the daily-ceiling case can be hours', () => {
    expect(classifyWait(901)).toEqual({ kind: 'later' });
    expect(classifyWait(7200)).toEqual({ kind: 'later' });
  });

  it('null, a non-number, NaN or a negative number is unknown', () => {
    for (const bad of [null, undefined, Number.NaN, -1, '30']) {
      expect(classifyWait(bad)).toEqual({ kind: 'unknown' });
    }
  });
});

describe('formatClock', () => {
  it('formats seconds as m:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(151)).toBe('2:31');
    expect(formatClock(180)).toBe('3:00');
    expect(formatClock(900)).toBe('15:00');
  });
});
