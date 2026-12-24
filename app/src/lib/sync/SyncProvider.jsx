import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useBackend } from '../backend/BackendProvider.jsx';
import { createSyncEngine } from './engine.js';
import { startSyncScheduler } from './scheduler.js';
import { onDataChanged } from './events.js';

/**
 * cloud-sync — React access to the sync engine. Without the provider (or with no server) there is no
 * engine and every screen behaves as before.
 */

const NO_ENGINE = Object.freeze({ subscribe: () => () => {}, getState: () => null });
const SyncContext = createContext(null);

export function SyncProvider({ children, engine: injected, auto = true }) {
  const { client, session, refreshSession } = useBackend();
  const engine = useMemo(
    () => injected ?? (client.isRemote ? createSyncEngine({ client }) : null),
    [injected, client]
  );
  const accountId = session?.account?.id ?? null;

  useEffect(() => {
    engine?.load();
  }, [engine, accountId]);

  // A run can end the session or find sync turned off elsewhere: show what the seam now holds.
  useEffect(() => {
    if (!engine) return undefined;
    let seen = engine.getState().cause;
    return engine.subscribe(() => {
      const { cause, notice } = engine.getState();
      if (cause === seen) return;
      seen = cause;
      if (cause) refreshSession(notice === 'session-ended' ? 'ended' : undefined);
    });
  }, [engine, refreshSession]);

  useEffect(() => (engine && auto ? startSyncScheduler({ engine }) : undefined), [engine, auto]);

  return <SyncContext.Provider value={engine}>{children}</SyncContext.Provider>;
}

/** @returns {{ engine: ReturnType<typeof createSyncEngine>|null, state: object|null }} */
export function useSync() {
  const engine = useContext(SyncContext);
  const { subscribe, getState } = engine ?? NO_ENGINE;
  return { engine, state: useSyncExternalStore(subscribe, getState) };
}

/** Sync is on and this phone is set up: what is deleted or restored here reaches the cloud. */
export function useSyncActive() {
  const { state } = useSync();
  const { session } = useBackend();
  return Boolean(state?.setUp && session?.account?.syncEnabled);
}

/** Changes whenever a sync changed local data; a dependency of the screens' load effects (AC15). */
export function useDataVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => onDataChanged(() => setVersion((v) => v + 1)), []);
  return version;
}
