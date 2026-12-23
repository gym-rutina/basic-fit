import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { createBackend } from './index.js';
import { LocalBackend } from './LocalBackend.js';

/**
 * React access to the backend seam. Mirrors I18nProvider's shape: a context
 * seeded with a working default (LocalBackend), so a component rendered WITHOUT
 * the provider still behaves, as the offline app.
 *
 * The provider is inert: it renders exactly its children (no wrapper element,
 * no UI), writes nothing and makes no request on mount.
 *
 * `useBackend()` returns:
 *   - client:  the BackendClient (Local or Http)
 *   - session: the current Session | null (re-render trigger for auth state)
 *   - refreshSession(reason?): re-read after a sign-in/out done outside React.
 *       reason 'ended' = the server killed the session (leaves a notice for the
 *       sign-in step); 'signedOut' = the user did.
 *   - endedNotice / clearEndedNotice(): null | 'ended' | 'purged' (the ended
 *       session was pending deletion)
 *   - deletionRequested / setDeletionRequested(): this page deleted the account
 *       and the date may not be known yet
 *       Both live in memory only (account-and-devices-ui D18, D29).
 *   - isRemote: true only when a real server is configured
 *
 * Screens do their own try/catch on client methods and use
 * shouldDegradeSilently() from ./errors.js to choose between "revert to
 * offline" and "show this problem"; the provider does not centralise that.
 */

const DEFAULT_VALUE = Object.freeze({
  client: new LocalBackend(),
  session: null,
  refreshSession: () => {},
  isRemote: false,
  endedNotice: null,
  clearEndedNotice: () => {},
  deletionRequested: false,
  setDeletionRequested: () => {},
});

const BackendContext = createContext(DEFAULT_VALUE);

/**
 * @param {{ children?: React.ReactNode, client?: import('./types').BackendClient }} props
 *   client: inject a backend (tests, previews); default is createBackend().
 */
export function BackendProvider({ children, client: injected }) {
  const client = useMemo(() => injected ?? createBackend(), [injected]);
  const [session, setSession] = useState(() => client.getSession());

  const [endedNotice, setEndedNotice] = useState(null);
  const [deletionRequested, setDeletionState] = useState(false);
  // The last session the UI saw. A plain refresh that finds none keeps it, so a
  // concurrent call cannot swallow the 'ended' report that follows.
  const seenRef = useRef(session);
  const deletionRef = useRef(false);

  const setDeletionRequested = useCallback((value) => {
    deletionRef.current = value;
    setDeletionState(value);
  }, []);
  const clearEndedNotice = useCallback(() => setEndedNotice(null), []);

  const refreshSession = useCallback(
    (reason) => {
      const next = client.getSession();
      setSession(next);
      if (next) {
        seenRef.current = next;
        setEndedNotice(null);
        return;
      }
      const seen = seenRef.current;
      if (!reason || !seen) return;
      if (reason === 'ended') {
        setEndedNotice(seen.account?.deletionScheduledFor || deletionRef.current ? 'purged' : 'ended');
      }
      seenRef.current = null;
      setDeletionRequested(false);
    },
    [client, setDeletionRequested]
  );

  const value = useMemo(
    () => ({
      client,
      session,
      refreshSession,
      isRemote: client.isRemote,
      endedNotice,
      clearEndedNotice,
      deletionRequested,
      setDeletionRequested,
    }),
    [client, session, refreshSession, endedNotice, clearEndedNotice, deletionRequested, setDeletionRequested]
  );

  return <BackendContext.Provider value={value}>{children}</BackendContext.Provider>;
}

export function useBackend() {
  return useContext(BackendContext);
}
