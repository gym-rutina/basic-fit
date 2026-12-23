/**
 * TypeScript mirror of openapi.yaml (contract v0.6.1). Hand-maintained; keep in
 * step with the contract SemVer (see README.md). These are the WIRE shapes:
 * what travels between the client and the backend. The client-side
 * `BackendClient` interface that returns them lives in the client repo, in
 * app/src/lib/backend/types.d.ts.
 */

/**
 * The closed error-code set (errors.md is the authority). Keep this union,
 * the errors.md table and the openapi.yaml `Error.code` enum identical; the
 * only code that is not on the wire is the client-only one, last in the list.
 */
export type ContractErrorCode =
  | 'invalid_request'
  | 'unknown_tenant'
  | 'invalid_credentials'
  | 'email_in_use'
  | 'unauthorized'
  | 'session_expired'
  | 'invalid_code'
  | 'account_deletion_pending'
  | 'no_credits'
  | 'plus_required'
  | 'unknown_pack'
  | 'invalid_intake'
  | 'generation_failed'
  | 'rate_limited'
  | 'daily_ceiling_reached'
  | 'sync_not_enabled'
  | 'no_snapshot'
  | 'revision_mismatch'
  | 'snapshot_too_large'
  | 'contract_version_unsupported'
  | 'health_consent_required'
  | 'consent_required'
  | 'not_implemented'
  | 'invalid_pairing_code'
  | 'pairing_expired'
  | 'provider_unavailable'
  | 'internal'
  | 'backend_unavailable';

/** Every non-2xx response body. */
export interface ContractError {
  code: ContractErrorCode;
  message: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
}

export interface Account {
  id: string;
  email: string;
  credits: number;
  /** The stored sync opt-in, not Plus. */
  syncEnabled: boolean;
  createdAt: string;
  /** Present only while a deletion is pending: the request time plus 15 days. Absent otherwise and after a restore. */
  deletionScheduledFor?: string;
}

export interface Session {
  token: string;
  expiresAt: string;
  account: Account;
}

/** POST /v1/account/codes. Mails a one-time six-digit code; used to sign in and to restore. */
export interface CodeRequest {
  email: string;
  /** BCP-47, the language of the code email. A missing or unsupported locale gets the tenant's first locale. */
  locale?: string;
}

/** POST /v1/account/codes, 202: seconds until another code may be requested for this email. */
export interface CodeRequestAccepted {
  resendAfter: number;
}

/** POST /v1/account/session. `code` is a six-digit string (leading zeros kept). */
export interface SessionRequest {
  email: string;
  code: string;
}

/** POST /v1/account/restore (Bearer). A fresh code for the session's own email; never an email. */
export interface RestoreRequest {
  code: string;
}

export interface CreditPack {
  packId: string;
  credits: number;
  priceDisplay: string;
  currency: string;
}

export interface CreditLedgerEntry {
  at: string;
  delta: number;
  reason: 'purchase' | 'generation_spend' | 'generation_refund' | 'adjustment';
  generationId?: string;
}

export interface CreditBalance {
  credits: number;
  ledger: CreditLedgerEntry[];
}

/** Express consent to immediate supply of digital content. */
export interface ConsentRecord {
  version: string;
  accepted: boolean;
}

/** A provider-hosted page (checkout, customer portal) the client opens. */
export interface HostedUrl {
  url: string;
  expiresAt?: string;
}

/** Draft shape: refined by the subscription feature. */
export interface Subscription {
  status: 'none' | 'active' | 'past_due' | 'canceled';
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
}

export interface SubscriptionCheckoutRequest {
  plan: 'plus' | 'pack';
  locale: string;
  consent: ConsentRecord;
}

/** Draft shape: refined by the withdrawal feature. */
export interface WithdrawalRequest {
  purchaseRef: string;
  declaration: string;
}

export interface WithdrawalAcknowledgement {
  withdrawalId: string;
  purchaseRef: string;
  declaration: string;
  declaredAt: string;
}

/** GET /v1/tenant/config. Public fields only; never a price id or a secret. */
export interface TenantConfig {
  tenantId: string;
  displayName: string;
  equipmentCatalogueVersion: string;
  generationOutputLocales: string[];
  plans: {
    plus: { creditsPerPeriod: number; subscriptionCreditCap: number };
    pack: { credits: number };
  };
}

/** GET /v1/health. The catalogue version is null without a valid tenant. */
export interface Health {
  status: 'ok';
  contractVersion: string;
  equipmentCatalogueVersion?: string | null;
}

export type GoalId = 'strength' | 'hypertrophy' | 'endurance' | 'general_fitness' | 'weight_loss';

export interface GenerationIntake {
  goals: GoalId[];
  experience: 'beginner' | 'intermediate' | 'advanced';
  daysPerWeek: number;
  sessionMinutes: number;
  equipmentContext: { clubId: string } | { fullCatalogue: true };
  /** Free-text health data. Only sent when healthDataConsent is true. */
  constraintsText?: string;
  healthDataConsent?: boolean;
  /** Optional prior history in the LLM-export shape. */
  history?: Record<string, unknown>;
  outputLocale: string;
}

export interface GenerationJob {
  jobId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  createdAt: string;
  attempts?: number;
  progressHint?: 'composing_prompt' | 'awaiting_model' | 'validating' | 'retrying' | 'finalising';
  result?: {
    /** Validated rutina, identical in shape to an imported one. */
    rutina: Record<string, unknown>;
    equipmentCatalogueVersion: string;
    generatedAt: string;
  };
  error?: { code: ContractErrorCode; message: string; details?: Record<string, unknown> };
}

/** The full-data-backup envelope, verbatim. */
export interface BackupEnvelope {
  formatVersion: number;
  appVersion: string;
  exportedAt: string;
  data: {
    rutinas: Array<{ id: string; rutina: Record<string, unknown>; importedAt: string; seq: number }>;
    activeRutinaId: string | null;
    sessions: Array<Record<string, unknown> & { id: string }>;
    lastWeights: Array<Record<string, unknown>>;
    settings: Record<string, unknown>;
  };
}

export interface SyncSnapshot extends BackupEnvelope {
  revision: string;
  storedAt: string;
}

/** The 412 body of PUT /v1/sync: the current snapshot beside the error's code and message. */
export interface SyncConflict extends SyncSnapshot {
  code: 'revision_mismatch';
  message: string;
}

/** POST /v1/devices/pairings: what a not-yet-linked watch sends. Nothing identifying. */
export interface PairingRequest {
  platform: 'zepp-os';
  model: string;
  appVersion: string;
  deviceName?: string;
}

export interface PairingTicket {
  pairingId: string;
  /** Six digits, shown on the watch, typed into the PWA. */
  code: string;
  /** Kept on the watch; never shown. */
  pollSecret: string;
  expiresAt: string;
  pollIntervalSec: number;
}

export interface PairingPending {
  status: 'pending';
  retryAfter: number;
}

/** Delivered once by POST /v1/devices/pairings/{pairingId}/token. */
export interface DeviceCredential {
  status: 'claimed';
  deviceToken: string;
  /** Optional (0.6.0): the linked account, masked, e.g. `a***@gmail.com`. Shown once on the watch's "linked" screen. */
  accountHint?: string;
  device: Device;
}

export interface Device {
  deviceId: string;
  platform: 'zepp-os';
  model: string;
  deviceName: string | null;
  linkedAt: string;
  lastSeenAt: string | null;
}

export type Difficulty = 'easy' | 'normal' | 'hard';
export type SessionStatus = 'active' | 'completed' | 'abandoned';

export interface WatchExercise {
  /** Computed server-side with the client's exerciseKey(). */
  exerciseKey: string;
  equipmentId: string | null;
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  technique: string[];
  intensity: string | null;
}

export interface WatchRutina {
  rutinaId: string;
  name: string;
  phaseName: string | null;
  phaseNumber: number | null;
  days: Array<{ label: string; exercises: WatchExercise[] }>;
}

/** GET /v1/watch/bundle. Active rutina only; never settings or the envelope. */
export interface WatchBundle {
  bundleFormat: 1;
  revision: string;
  generatedAt: string;
  rutina: WatchRutina | null;
  /** Newest-first, active rutina only, at most 20. */
  recentSessions: Array<{ id: string; dayIndex: number; status: SessionStatus; endedAt: string | null }>;
  exerciseStats: Array<{
    exerciseKey: string;
    lastWeight: number | null;
    lastAt: string | null;
    /** Newest-first, at most 3. */
    recent: Array<{ weight: number; difficulty: Difficulty | null; at: string }>;
  }>;
}

/** One session recorded on the watch: the PWA session shape + source, heartRate, durationSec. */
export interface WatchSession {
  id: string;
  source: 'watch';
  rutinaId: string;
  rutinaName: string;
  phaseName: string | null;
  phaseNumber: number | null;
  dayIndex: number;
  dayLabel: string;
  status: SessionStatus;
  startedAt: string;
  endedAt: string | null;
  exercises: Array<{
    equipmentId: string | null;
    name: string;
    sets: number;
    reps: string;
    weightUsed: number | null;
    difficulty: Difficulty | null;
    completedAt: string | null;
  }>;
  /** null when the watch had no samples — never estimated. */
  heartRate: { avg: number; max: number } | null;
  durationSec: number | null;
}

/** POST /v1/watch/sessions response. */
export interface WatchPushResult {
  /** The watch dequeues exactly these ids. */
  accepted: string[];
  rejected: Array<{ id: string; reason: 'id_conflict' }>;
  revision: string;
}

/**
 * POST /v1/club-equipment/reports. Exactly these six fields and nothing else:
 * the collector rejects any extra field and persists no IP address, user agent
 * or fingerprint.
 */
export interface ClubEquipmentReport {
  reportId: string;
  clubId: string;
  equipmentId: string;
  signal: 'present' | 'absent';
  method: 'session' | 'catalog';
  reportedAt: string;
}
