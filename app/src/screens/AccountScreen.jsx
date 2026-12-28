import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Button } from '../../../design-system/components/primitives/Button.jsx';
import { ScreenBackButton } from '../components/ScreenBackButton.jsx';
import { ScreenHeader } from '../components/ScreenHeader.jsx';
import { PageShell, PAGE_BOTTOM_CLEARANCE } from '../components/PageShell.jsx';
import { ConfirmSheet } from '../components/ConfirmSheet.jsx';
import { AccountGuide } from '../components/account/AccountGuide.jsx';
import { AccountRow } from '../components/account/AccountRow.jsx';
import { CodeStep } from '../components/account/CodeStep.jsx';
import { DevicesSection } from '../components/account/DevicesSection.jsx';
import { EmailStep } from '../components/account/EmailStep.jsx';
import { PendingBanner } from '../components/account/PendingBanner.jsx';
import { SuccessLine } from '../components/account/SuccessLine.jsx';
import { SyncSection, useSyncToggle } from '../components/account/SyncSection.jsx';
import { isDeadToken } from '../components/account/errorText.js';
import { BODY_MUTED, DIVIDER } from '../components/account/styles.js';
import { useI18n } from '../i18n/index.js';
import { useBackend } from '../lib/backend/BackendProvider.jsx';
import { useSync } from '../lib/sync/SyncProvider.jsx';
import { getPendingState } from '../lib/account/pendingState.js';

/**
 * account-and-devices-ui — the `/account` route. With no backend it does not
 * exist: straight back to Settings, no request, no write (AC6).
 */
export function AccountScreen() {
  const { isRemote } = useBackend();
  return isRemote ? <AccountView /> : <Navigate to="/settings" replace />;
}

/** Signed out: email step, then code step. All React state (AC43). */
function SignedOut({ onSignIn, announce }) {
  const { client, endedNotice, clearEndedNotice } = useBackend();
  const { t, locale } = useI18n();
  const [email, setEmail] = useState('');
  const [codeSent, setCodeSent] = useState(null); // { address, resendAfter }
  const [changing, setChanging] = useState(false);
  const request = (address) => client.requestCode(address, locale);

  if (!codeSent) {
    return (
      <EmailStep
        email={email}
        onEmailChange={setEmail}
        notice={endedNotice}
        focusField={changing}
        onSend={async (address) => {
          clearEndedNotice();
          announce('');
          const { resendAfter } = await request(address);
          setCodeSent({ address, resendAfter });
        }}
      />
    );
  }

  return (
    <CodeStep
      heading={t('account.code.heading')}
      sentTo={t('account.code.sentTo', { email: codeSent.address })}
      resendAfter={codeSent.resendAfter}
      onVerify={(code) => onSignIn(codeSent.address, code)}
      onResend={async () => ({ value: await request(codeSent.address) })}
      secondaryLabel={t('account.code.changeEmail')}
      onSecondary={() => {
        setChanging(true);
        setCodeSent(null);
      }}
      announce={announce}
    />
  );
}

/** Signed in and not pending: Sync, Devices, Delete. */
function SignedIn({ client, seam, refreshAccount, syncEnabled, setSyncOverride, onDeleted, announce }) {
  const { setDeletionRequested } = useBackend();
  const { t } = useI18n();
  const syncRef = useRef(null);
  const sync = useSyncToggle({ client, seam, refreshAccount, setSyncOverride, announce });
  const { engine } = useSync();
  const pullFirst = Boolean(engine && syncEnabled);
  const [sheet, setSheet] = useState(null); // { busy, error } while the delete confirm is open

  /** The result of a failed turn-on shows in the Sync row, which may be off screen. */
  const turnOnFromDevices = async () => {
    const outcome = await sync.turnOn();
    if (outcome === 'failed') {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      syncRef.current.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      syncRef.current.focus();
    }
    return outcome;
  };

  const confirmDelete = async () => {
    setSheet({ busy: true, error: null });
    try {
      // One download first, so nothing that only the cloud holds is lost (AC23); a failure does not stop the deletion.
      if (pullFirst) await engine.pull();
      const deleted = await seam(async () => {
        await client.deleteAccount();
        setDeletionRequested(true);
        onDeleted();
      });
      if (!deleted) setSheet(null);
    } catch (err) {
      setSheet({ busy: false, error: t(err.code === 'backend_unavailable' ? 'account.error.offline' : 'account.delete.error') });
    }
  };

  return (
    <>
      <hr aria-hidden="true" style={DIVIDER} />
      <SyncSection ref={syncRef} enabled={syncEnabled} sync={sync} announce={announce} />
      <DevicesSection
        client={client}
        seam={seam}
        refreshAccount={refreshAccount}
        syncEnabled={syncEnabled}
        syncBusy={sync.busy}
        onTurnOnSync={turnOnFromDevices}
        setSyncOverride={setSyncOverride}
        announce={announce}
      />
      <hr aria-hidden="true" style={DIVIDER} />
      <Button variant="ghost" onClick={() => setSheet({ busy: false, error: null })} style={{ minHeight: 44, paddingInline: 8, color: 'var(--bf-danger)' }}>
        {t('account.delete.action')}
      </Button>
      {sheet && (
        <ConfirmSheet
          danger
          title={t('account.delete.title')}
          description={
            <>
              <span style={{ display: 'block' }}>{t('account.delete.body')}</span>
              <span style={{ display: 'block', marginTop: 'var(--space-4)' }}>{t('account.delete.bodyWatches')}</span>
              {pullFirst && <span style={{ display: 'block', marginTop: 'var(--space-4)' }}>{t('sync.accountDelete.first')}</span>}
            </>
          }
          primaryLabel={t(sheet.busy ? 'account.delete.busy' : 'account.delete.action')}
          onPrimary={confirmDelete}
          onCancel={() => setSheet(null)}
          busy={sheet.busy}
          error={sheet.error}
        />
      )}
    </>
  );
}

function AccountView() {
  const { client, session, refreshSession, deletionRequested, setDeletionRequested } = useBackend();
  const { t, locale } = useI18n();
  const headingRef = useRef(null);
  const opened = useRef(false);
  const [announcement, announce] = useState('');
  const [refreshing, setRefreshing] = useState(() => Boolean(session));
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [syncOverride, setSyncOverride] = useState(null);
  const [flash, setFlash] = useState(null); // 'account.created' | 'account.signedIn' | 'account.restored'
  const [justDeleted, setJustDeleted] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  /** `getAccount()` into the stored session. @returns {Promise<boolean>} whether it worked */
  const refreshAccount = useCallback(async () => {
    try {
      await client.getAccount();
      setRefreshFailed(false);
      setSyncOverride(null);
      setDeletionRequested(false);
      return true;
    } catch (err) {
      if (isDeadToken(err)) refreshSession('ended');
      else setRefreshFailed(true);
      return false;
    } finally {
      refreshSession();
    }
  }, [client, refreshSession, setDeletionRequested]);

  /**
   * Every seam call of a signed-in view goes through here (AC26).
   * Resolves `{ value }`, or null when the screen dealt with the failure (dead
   * token, pending deletion); any other error is the caller's to show.
   */
  const seam = useCallback(
    async (call) => {
      try {
        return { value: await call() };
      } catch (err) {
        if (isDeadToken(err)) refreshSession('ended');
        else if (err.code === 'account_deletion_pending') await refreshAccount();
        else throw err;
        return null;
      } finally {
        refreshSession();
      }
    },
    [refreshSession, refreshAccount]
  );

  // Opening the screen signed in refreshes the account once (AC15).
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (session) refreshAccount().finally(() => setRefreshing(false));
  }, []);

  const showFlash = (key) => {
    setFlash(key);
    announce(t(key));
    headingRef.current.focus();
  };

  const signIn = (email, code) =>
    seam(async () => {
      const { created } = await client.signInWithCode(email, code);
      setRefreshFailed(false);
      setSyncOverride(null);
      setJustDeleted(false);
      showFlash(created ? 'account.created' : 'account.signedIn');
    });

  const restore = (code) =>
    seam(async () => {
      await client.restoreAccount(code);
      setDeletionRequested(false);
      setJustDeleted(false);
      showFlash('account.restored');
    });

  const signOut = async () => {
    setSigningOut(true);
    try {
      await client.signOut();
    } catch {
      // The seam has dropped the local session either way (D10).
    } finally {
      setFlash(null);
      setSigningOut(false);
      refreshSession('signedOut');
      announce(t('account.signedOutStatus'));
    }
  };

  const pending = getPendingState(session?.account, { deletionRequested });
  const isPending = pending.status === 'pending';

  let body;
  if (!session) {
    body = <SignedOut onSignIn={signIn} announce={announce} />;
  } else {
    let view;
    if (refreshing && pending.status === 'unknown') {
      // A date too old to trust: offer nothing until the refresh settles (D29).
      view = <p aria-busy="true" style={BODY_MUTED}>{t('account.checking')}</p>;
    } else if (isPending) {
      view = (
        <PendingBanner
          date={pending.date}
          email={session.account.email}
          focusHeading={justDeleted}
          onRequestCode={() => seam(() => client.requestCode(session.account.email, locale))}
          onRestore={restore}
          announce={announce}
        />
      );
    } else {
      view = (
        <SignedIn
          client={client}
          seam={seam}
          refreshAccount={refreshAccount}
          syncEnabled={syncOverride ?? session.account.syncEnabled}
          setSyncOverride={setSyncOverride}
          onDeleted={() => {
            setFlash(null);
            setJustDeleted(true);
          }}
          announce={announce}
        />
      );
    }
    body = (
      <>
        {flash && !isPending && <SuccessLine>{t(flash)}</SuccessLine>}
        <AccountRow email={session.account.email} signingOut={signingOut} onSignOut={signOut} refreshFailed={refreshFailed} />
        <fieldset disabled={signingOut} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
          {view}
        </fieldset>
      </>
    );
  }

  return (
    <PageShell bottomPad={PAGE_BOTTOM_CLEARANCE}>
      <ScreenHeader
        title={
          <span ref={headingRef} tabIndex={-1} style={{ outline: 'none' }}>
            {t('account.title')}
          </span>
        }
        leading={<ScreenBackButton />}
      />
      <div style={{ maxWidth: 480, margin: '0 auto', paddingInline: 'var(--page-pad-x)', paddingTop: 'var(--space-4)' }}>
        {body}
        <AccountGuide />
        <div role="status" className="sr-only">{announcement}</div>
      </div>
    </PageShell>
  );
}
