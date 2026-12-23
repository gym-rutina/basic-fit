import { retryAfterSeconds } from '../../lib/backend/errors.js';
import { classifyWait } from '../../lib/account/waitTime.js';

/** Copy for a seam rejection is chosen by `code` only, never `message` (contract/errors.md). */

/** The server killed the session; the seam has already dropped it. */
export const isDeadToken = (err) => err?.code === 'session_expired' || err?.code === 'unauthorized';

function rateLimitText(err, t) {
  const wait = classifyWait(retryAfterSeconds(err));
  if (wait.kind === 'later') return t('account.code.later');
  if (wait.kind === 'unknown') return t('account.error.rateLimitedGeneric');
  const time = wait.seconds < 60
    ? t('common.secondsFull', { n: wait.seconds })
    : t('account.time.minutes', { n: Math.ceil(wait.seconds / 60) });
  return t('account.error.rateLimited', { time });
}

export function errorText(err, t) {
  switch (err?.code) {
    case 'rate_limited':
      return rateLimitText(err, t);
    case 'provider_unavailable':
      return t('account.error.providerUnavailable');
    case 'backend_unavailable':
      return t('account.error.offline');
    case 'invalid_request':
      return t('account.error.invalidRequest');
    default:
      return t('account.error.generic');
  }
}
