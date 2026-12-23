/**
 * "Is this account pending deletion?" (account-and-devices-ui AC39, D29).
 * The one derivation Settings and Account share. Pure: the clock is an argument.
 */

/** The contract's "15 days plus up to 24 hours": past this, a stored date proves nothing. */
export const STALE_AFTER_MS = 24 * 3600_000;

/**
 * @param {{ deletionScheduledFor?: string } | null | undefined} account
 * @param {{ now?: number, deletionRequested?: boolean }} [opts]
 *   deletionRequested: this page just completed deleteAccount() and may not know the date yet.
 * @returns {{ status: 'none' | 'pending' | 'unknown', date: string | null }}
 */
export function getPendingState(account, { now = Date.now(), deletionRequested = false } = {}) {
  const date = account?.deletionScheduledFor;
  if (date) {
    return Date.parse(date) < now - STALE_AFTER_MS ? { status: 'unknown', date: null } : { status: 'pending', date };
  }
  return { status: account && deletionRequested ? 'pending' : 'none', date: null };
}
