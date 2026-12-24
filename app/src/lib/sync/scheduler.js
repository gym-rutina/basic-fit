/** cloud-sync D9 — when an automatic sync runs. The engine's own gates decide whether anything is sent. */

import { onLocalChange } from './events.js';

const FOREGROUND_EVERY_MS = 5 * 60_000;

/** @returns {() => void} stop */
export function startSyncScheduler({ engine, now = Date.now, win = window, doc = document }) {
  const sync = () => void engine.syncNow();
  let openedAt = now();
  const onVisibility = () => {
    if (doc.visibilityState !== 'visible' || now() - openedAt < FOREGROUND_EVERY_MS) return;
    openedAt = now();
    sync();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('online', sync);
  const offChange = onLocalChange(sync);
  sync();
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('online', sync);
    offChange();
  };
}
