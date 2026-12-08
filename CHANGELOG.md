# Contract changelog

SemVer on `openapi.yaml` `info.version`. Every entry = one PR to the public
client repo (`gym-rutina/basic-fit`), followed by the backend repo
(`gym-rutina/backend`) pulling the `contract/` subtree to that commit (see
`README.md` — cross-repo change protocol).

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
