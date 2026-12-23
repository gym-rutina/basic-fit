import { describe, it, expect } from 'vitest';
import { getPendingState, STALE_AFTER_MS } from './pendingState.js';

/**
 * account-and-devices-ui AC39 / D12 / D29 — "pending" comes from the date as
 * well as the flag, and a date more than 24 h in the past is UNKNOWN, not
 * pending (the contract's "15 days plus up to 24 hours"). Pure: the clock is an
 * argument, so the boundary is exact.
 */

const NOW = Date.parse('2026-12-21T12:00:00.000Z');
const HOUR = 3600_000;
const at = (offsetMs) => new Date(NOW + offsetMs).toISOString();
const acct = (deletionScheduledFor) => ({ id: 'a', email: 'a@b.c', credits: 0, syncEnabled: false, createdAt: '2026-12-01T00:00:00.000Z', ...(deletionScheduledFor ? { deletionScheduledFor } : {}) });

describe('getPendingState', () => {
  it('uses a 24 hour margin', () => {
    expect(STALE_AFTER_MS).toBe(24 * HOUR);
  });

  it('no account, or an account without a date and without the flag → none', () => {
    expect(getPendingState(null, { now: NOW })).toEqual({ status: 'none', date: null });
    expect(getPendingState(acct(), { now: NOW })).toEqual({ status: 'none', date: null });
  });

  it('a date in the future → pending, carrying that date', () => {
    expect(getPendingState(acct(at(5 * 24 * HOUR)), { now: NOW })).toEqual({ status: 'pending', date: at(5 * 24 * HOUR) });
  });

  it('a date 1 h ahead is still pending (spec AC39 fixed-clock case)', () => {
    expect(getPendingState(acct(at(HOUR)), { now: NOW }).status).toBe('pending');
  });

  it('a date up to 24 h in the past is still pending (grace margin), 25 h past is unknown', () => {
    expect(getPendingState(acct(at(-HOUR)), { now: NOW }).status).toBe('pending');
    expect(getPendingState(acct(at(-24 * HOUR)), { now: NOW }).status).toBe('pending');
    expect(getPendingState(acct(at(-25 * HOUR)), { now: NOW })).toEqual({ status: 'unknown', date: null });
  });

  it('the local post-delete flag alone is pending with no date (the date is not known yet)', () => {
    expect(getPendingState(acct(), { now: NOW, deletionRequested: true })).toEqual({ status: 'pending', date: null });
  });

  it('a known stale date wins over the flag: unknown, never a past date shown as pending', () => {
    expect(getPendingState(acct(at(-30 * HOUR)), { now: NOW, deletionRequested: true }).status).toBe('unknown');
  });

  it('defaults the clock to Date.now()', () => {
    expect(getPendingState(acct(new Date(Date.now() + 2 * HOUR).toISOString())).status).toBe('pending');
    expect(getPendingState(acct(new Date(Date.now() - 48 * HOUR).toISOString())).status).toBe('unknown');
  });
});
