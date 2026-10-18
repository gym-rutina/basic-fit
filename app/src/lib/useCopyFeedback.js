import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a "copied" confirmation stays visible. */
export const COPIED_FEEDBACK_MS = 2000;

/**
 * The transient "copied" flag behind every copy button: `flashCopied()` raises
 * it and lowers it again after COPIED_FEEDBACK_MS. A second call restarts the
 * window; the timer is cleared on unmount.
 *
 * @returns {[boolean, () => void]} `[copied, flashCopied]`
 */
export function useCopyFeedback() {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const flashCopied = useCallback(() => {
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
  }, []);

  return [copied, flashCopied];
}
