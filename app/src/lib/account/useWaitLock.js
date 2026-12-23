import { useEffect, useRef, useState } from 'react';
import { classifyWait } from './waitTime.js';

/** Deadline for a wait: null = not locked, Infinity = "try again later". */
function deadlineFor(seconds) {
  const wait = classifyWait(seconds);
  if (wait.kind === 'later') return Infinity;
  return wait.kind === 'countdown' && wait.seconds > 0 ? Date.now() + wait.seconds * 1000 : null;
}

/**
 * A control the server told us to leave alone for a while. Deadline-based (a
 * throttled background tab cannot drift), one interval while counting.
 *
 * @param {() => void} onElapsed  called once when a countdown reaches 0
 * @param {number} [initialSeconds]
 * @returns {{ locked: boolean, later: boolean, seconds: number, start: (seconds: number|null) => void }}
 */
export function useWaitLock(onElapsed, initialSeconds) {
  const [deadline, setDeadline] = useState(() => deadlineFor(initialSeconds));
  const [, tick] = useState(0);
  const elapsedRef = useRef(onElapsed);
  elapsedRef.current = onElapsed;

  useEffect(() => {
    if (deadline === null || deadline === Infinity) return undefined;
    const id = setInterval(() => {
      if (Date.now() < deadline) {
        tick((n) => n + 1);
        return;
      }
      clearInterval(id);
      setDeadline(null);
      elapsedRef.current();
    }, 1000);
    return () => clearInterval(id);
  }, [deadline]);

  const later = deadline === Infinity;
  return {
    locked: deadline !== null,
    later,
    seconds: deadline === null || later ? 0 : Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
    start: (seconds) => setDeadline(deadlineFor(seconds)),
  };
}
