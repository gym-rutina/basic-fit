# Contract changelog

SemVer on `openapi.yaml` `info.version`. Every entry = one PR to the public
client repo (`gym-rutina/basic-fit`), followed by the backend repo
(`gym-rutina/backend`) pulling the `contract/` subtree to that commit (see
`README.md` — cross-repo change protocol).

## 0.5.0 — 2026-12-15 — passwordless email-code accounts

Accounts move from email + password to a **six-digit code sent by email**: the
first valid code for an address creates the account, and a deletion has a
15-day grace with restore by a fresh code. A breaking change inside 0.x (a MINOR
bump, see `README.md`), not a major bump: the server's version guard compares
the major only and `0` stays valid.

- **`POST /v1/account` (sign-up) is removed**, together with the schemas
  `SignUpRequest` and `SignInRequest`; `/v1/account` keeps `GET` and `DELETE`.
  There are no passwords any more.
- **New `POST /v1/account/codes`** — body `CodeRequest {email, locale?}`;
  `202 {resendAfter: 180}`, the same answer for an email with an account,
  without one or scheduled for deletion; `400`; `429` (`details.retryAfter` for
  every cause: 180 s cooldown, hourly cap, daily ceiling, per-client limiter);
  `503 provider_unavailable` when the mail cannot be sent. The code email is
  translated for es, en, fr, nl and de; a missing or unsupported `locale` gets
  the tenant's first locale (basicfit: es); a supported locale with no template
  yet (be) gets English.
- **`POST /v1/account/session` now takes `SessionRequest {email, code}`**
  (`code` pattern `^[0-9]{6}$`): `200` for an existing account, `201` when the
  code created the account, `400`, `401 invalid_code`, `429`. An account
  scheduled for deletion signs in normally (`200`, `deletionScheduledFor` set).
- **`DELETE /v1/account` answers `202 {deletedWithin: "16d"}`** (15-day grace
  plus up to 24 h to the daily purge; it was `"30d"`), idempotent and
  restorable. **`Account` gains the optional `deletionScheduledFor`**
  (date-time), present only while a deletion is pending.
- **New `POST /v1/account/restore`** — Bearer **and** body `RestoreRequest
  {code}` (a fresh code requested through `POST /v1/account/codes` for the
  account's email; the body never carries an email): `200 Account` without
  `deletionScheduledFor`, `400`, `401` (`unauthorized` / `session_expired` for
  the token, `invalid_code` for the code), `429`. The attempt counter is shared
  with `/session`. No `403`: restore is account management.
- **Two new error codes:** `invalid_code` (401; returned by `/session` and
  `/restore` for every bad-code cause; never a session-gone signal) and
  `account_deletion_pending` (403). While an account is scheduled for deletion,
  every authenticated operation except `GET`/`DELETE /v1/account`,
  `POST /v1/account/restore` and `DELETE /v1/account/session` answers
  `403 account_deletion_pending`, for session and device tokens alike, and each
  such operation now declares a `403`. `401` keeps one meaning: the token is
  dead. The watch keeps its upload queue on this 403 (`errors.md` rule 5).
- **`invalid_credentials` and `email_in_use` stay in the enum but are
  not emitted since 0.5.0**; they are dropped at 1.0.
- `errors.md`: rows for the two new codes; rule 1 (degrade silently) and rule 5
  (the watch reads five codes) updated; `provider_unavailable` is a foreground
  answer on `POST /v1/account/codes`; `rate_limited` documents
  `details.retryAfter` on `/codes`, `/session` and `/restore`. `types.d.ts`:
  `CodeRequest`, `CodeRequestAccepted`, `SessionRequest`, `RestoreRequest`,
  `Account.deletionScheduledFor`.
- **Order of change:** this public PR first, then the backend runs
  `git subtree pull` and bumps its `CONTRACT_VERSION` to 0.5.0.
- **Deployment order:** the backend is deployed before any client build that
  uses the code flow (a client ahead of its backend meets `404 invalid_request`).
  No dual-support period and no 0.4.0 route; the watch stays on 0.4.0 and is
  served because the guard compares the major.

## 0.4.0 addendum — 2026-12-08 — session-core (no wire change)

- New generated folder `contract/session-core/` (CommonJS, no dependencies):
  `resolveNextDayIndex`, `sessionReducer`, `exerciseKey`, `slugifyExerciseName`,
  built from the PWA sources by `npm run build:contract`, next to `rutina-core/`.
- There is no wire change: `openapi.yaml` is untouched and the contract version
  stays **0.4.0**; consumers need no version pin change, only a subtree pull.
- A drift test fails if the committed copy is stale.

## 0.4.0 — 2026-11-26 — watch pairing and watch sync

A second client: the Zepp OS watch app (`amazfit-gym-rutina`, Plus only). All
new operations are `x-status: draft`.

- **New security scheme `deviceAuth`:** a device token, scoped to the `watch`
  operations, revocable, never written into a backup or snapshot.
- **Pairing (new `devices` tag):** `POST /v1/devices/pairings` (watch opens a
  pairing: six-digit `code` + private `pollSecret`, no account),
  `POST /v1/devices/pairings/{pairingId}/token` (watch polls: `202` pending,
  `200` device credential delivered once, otherwise `410`),
  `POST /v1/devices/claim` (signed-in PWA user enters the code; needs Plus and
  sync enabled), `GET /v1/devices`, `DELETE /v1/devices/{deviceId}` (revoke,
  idempotent).
- **Watch sync (new `watch` tag):** `GET /v1/watch/bundle` — active rutina,
  newest 20 session stubs for next-day rotation, per-exercise last weight and
  last-3 trend; `exerciseKey` computed server-side; `If-None-Match` → `304`.
  `POST /v1/watch/sessions` — up to 20 sessions per call, **merged server-side**
  into the sync snapshot by id (append; replace only watch-sourced sessions; a
  terminal status never regresses to `active`; foreign ids → `id_conflict`;
  never touches rutinas, settings or `lastWeights`).
- **Session shape gains three optional fields** (written only by the watch):
  `source: "watch"`, `heartRate: {avg, max} | null`, `durationSec`. The backup
  `formatVersion` stays **1** (unknown session fields were already allowed);
  documented in `docs/backup-format.md`.
- **Two new error codes:** **`invalid_pairing_code`** (400, claim form) and
  **`pairing_expired`** (410, watch opens a new pairing). errors.md gains a
  watch rule: `unauthorized` on a device token wipes the watch; `plus_required`,
  `sync_not_enabled`, `no_snapshot` keep its upload queue.

## 0.3.0 — 2026-10-17 — backend bootstrap

- **`ClubEquipmentReport` shrinks to exactly the six fields the shipped client
  already sends:** `reportId` (UUID), `clubId`, `equipmentId`, `signal`
  (`present` | `absent`), `method` (`session` | `catalog`), `reportedAt`. It is
  `additionalProperties: false`. The fields **`note`**,
  **`substituteEquipmentId`** and **`catalogueVersion`** are **removed**
  (privacy: nothing that identifies a person or a device).
- **Privacy statement on `POST /v1/club-equipment/reports`:** the collector
  persists no IP address, no user agent and no fingerprint (nor any hash or
  truncation of them); abuse limiting is in-memory only.
- **New subscription endpoints (draft):** `GET /v1/subscription`,
  `POST /v1/subscription/checkout` (selects `plus` or `pack`, carries locale and
  the express-consent record `{version, accepted}`, returns a hosted-checkout
  URL), `POST /v1/subscription/portal` (returns a portal URL).
  `POST /v1/credits/checkout` stays for packs.
- **New withdrawal endpoint (draft):** `POST /v1/withdrawals` (declaration +
  purchase reference → acknowledgement).
- **Webhook renamed:** `POST /v1/webhooks/lemonsqueezy` → **`POST
  /v1/webhooks/stripe`** (Stripe direct is decided). It takes no `X-Tenant-Id`:
  the tenant comes from the verified event.
- **Three new error codes:** **`not_implemented`** (501, degrade silently),
  **`consent_required`** (400), **`plus_required`** (402, degrade silently — a
  passive "available with Plus"). Sync operations may answer `plus_required`.
- **`Error.code` is now an enum** in `openapi.yaml` (it was a free string),
  identical to `errors.md` and `types.d.ts` minus the client-only
  `backend_unavailable`. `unknown_pack`, listed in `errors.md` but missing from
  `types.d.ts`, is reconciled.
- **`GET /v1/health`:** `required` is now `[status, contractVersion]`;
  `equipmentCatalogueVersion` is `null` without a valid tenant. Health is
  tenant-agnostic and never fails on a bad tenant.
- **`GET /v1/tenant/config`** gains `plans` (grant sizes only: `plus.creditsPerPeriod`,
  `plus.subscriptionCreditCap`, `pack.credits` — never a price id) and requires
  `displayName`.
- **`X-Tenant-Id` / `X-Contract-Version`** are declared per path
  (`components.parameters`) instead of only described in prose.
- **`servers`** is a placeholder host that cannot resolve; nothing is deployed.
- **`rutina-core/`** (generated copy of the shared rutina validator and its
  schema, `npm run build:contract`) now ships alongside the contract.
- `types.d.ts` carries the wire types only; the client-side `BackendClient`
  interface lives in the client repo.

## 0.2.0 — 2026-08-28 — white-label / multi-tenant

- **`X-Tenant-Id` header now required on every endpoint** (components.parameters
  TenantId). Backend scopes all data by tenant; `basicfit` is tenant #1.
- New error code **`unknown_tenant`** (400) — in the degrade-silently set.
- New endpoint **`GET /v1/tenant/config`** — per-tenant catalogue version +
  supported generation output locales.
- `/v1/health` `equipmentCatalogueVersion` note updated: it's per-tenant,
  resolved from `X-Tenant-Id`.

## 0.1.0 — 2026-08-28

Initial contract. Endpoints for account, generation, credits/checkout + provider
webhook, sync, plus the club-equipment collector. Error taxonomy in `errors.md`.

- Payment provider left out of the contract on purpose — `checkoutUrl` is
  opaque, so Stripe-direct vs Lemon Squeezy does not change the client
  contract, only the `/v1/webhooks/*` handler name.
- LLM provider likewise absent — `/v1/generations` is provider-agnostic;
  OpenRouter vs direct OpenAI is a backend detail.
