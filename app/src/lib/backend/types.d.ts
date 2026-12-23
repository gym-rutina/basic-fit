/**
 * The client-side seam interface. The WIRE types (what travels over HTTP) are
 * the contract's, imported from contract/types.d.ts, never copied here: the
 * contract is the single source of truth and this file cannot drift from it.
 */

import type {
  Account,
  BackupEnvelope,
  CreditBalance,
  CreditPack,
  Device,
  GenerationIntake,
  GenerationJob,
  HostedUrl,
  Session,
  Subscription,
  SubscriptionCheckoutRequest,
  SyncSnapshot,
  WithdrawalAcknowledgement,
  WithdrawalRequest,
} from '../../../../contract/types';

export type {
  ContractErrorCode,
  Account,
  Session,
  CreditPack,
  CreditBalance,
  Device,
  GenerationIntake,
  GenerationJob,
  BackupEnvelope,
  SyncSnapshot,
  Subscription,
} from '../../../../contract/types';

/**
 * The single interface every screen depends on. LocalBackend and HttpBackend
 * both implement it. Methods reject with BackendError (errors.js): never a raw
 * fetch rejection, never an HTTP status.
 *
 * It deliberately has NO club-equipment method: anonymous reports travel
 * through reportOutbox / reportFlush, the one queue and the one transport.
 */
export interface BackendClient {
  /** true only when a real server is configured. */
  readonly isRemote: boolean;

  // account
  getSession(): Session | null;
  /** Mails a six-digit code (sign-in and restore). `locale` is the language of the email. Writes nothing. */
  requestCode(email: string, locale?: string): Promise<{ resendAfter: number }>;
  /** `code` is sent verbatim as a string; `created` is true when this code created the account (HTTP 201). */
  signInWithCode(email: string, code: string): Promise<{ session: Session; created: boolean }>;
  /** Cancels a pending deletion. `code` is a fresh code requested with `requestCode(getSession().account.email)`. */
  restoreAccount(code: string): Promise<Account>;
  signOut(): Promise<void>;
  getAccount(): Promise<Account>;
  deleteAccount(): Promise<{ deletedWithin: string }>;

  // devices
  listDevices(): Promise<Device[]>;
  /** `code` is the watch's pairing code, sent verbatim as a string. */
  claimDevice(code: string): Promise<Device>;
  /** Idempotent: unlinking an unknown id resolves. */
  revokeDevice(deviceId: string): Promise<void>;

  // credits
  getCreditPacks(locale: string): Promise<CreditPack[]>;
  getCreditBalance(): Promise<CreditBalance>;
  startCheckout(input: { packId: string; locale?: string }): Promise<{ checkoutUrl: string; expiresAt: string }>;

  // subscription (draft)
  getSubscription(): Promise<Subscription>;
  startSubscriptionCheckout(input: SubscriptionCheckoutRequest): Promise<HostedUrl>;
  openSubscriptionPortal(): Promise<HostedUrl>;

  // withdrawals (draft)
  submitWithdrawal(input: WithdrawalRequest): Promise<WithdrawalAcknowledgement>;

  // generation
  startGeneration(intake: GenerationIntake): Promise<GenerationJob>;
  getGeneration(jobId: string): Promise<GenerationJob>;

  // sync
  setSyncEnabled(enabled: boolean): Promise<{ enabled: boolean }>;
  fetchSnapshot(): Promise<SyncSnapshot>;
  pushSnapshot(envelope: BackupEnvelope, ifMatch: string): Promise<{ revision: string; storedAt: string }>;
}
