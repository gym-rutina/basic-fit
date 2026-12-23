# Error taxonomy — client ⇄ backend

Every non-2xx response body is `{ code, message, retryable?, details? }`.
`code` is the **stable contract enum** below; `message` is human copy (localised
server-side by the request's `locale`); `retryable` tells the client whether a
blind retry could help; `details` is free-form diagnostic data.

The client branches on `code` **only** — never on HTTP status, never on message
text (`app/src/lib/backend/errors.js`). One body carries more: the `412` of
`PUT /v1/sync` has the server snapshot beside `code` and `message`.

| Code | HTTP | Retryable | Client behaviour |
|---|---|---|---|
| `invalid_request` | 400 (405 for a wrong method) | no | Bug or malformed input — show a generic "something's off", log. |
| `unknown_tenant` | 400 | no | `X-Tenant-Id` missing / unknown / inactive. Build-config bug — the client's `VITE_TENANT_ID` is wrong or the tenant is disabled server-side. **Degrade silently** (act as offline); log loudly. |
| `invalid_credentials` | 401 | no | **Not emitted since 0.5.0 (no passwords).** Kept in the enum for compatibility; dropped at 1.0. |
| `email_in_use` | 409 | no | **Not emitted since 0.5.0 (no passwords).** Kept in the enum for compatibility; dropped at 1.0. |
| `unauthorized` | 401 | no | **Degrade silently** — drop session, revert to signed-out/offline. |
| `session_expired` | 401 | no | **Degrade silently** — same as above. Never an error screen. |
| `invalid_code` | 401 | no | The emailed code is wrong, expired, already used, superseded by a newer code, exhausted (five wrong attempts), or none requested: one answer for every cause, so the endpoint is no oracle. Returned by `POST /v1/account/session` **and** `POST /v1/account/restore`. Code form: "that code is wrong or expired, ask for a new one". **Not** degrade-silently, and **never** a session-gone signal: on `/restore` the session is authenticated and stays, so a mistyped code never signs the user out. |
| `account_deletion_pending` | 403 | no | The account is scheduled for deletion (15-day grace) and the call is not account management (`GET`/`DELETE /v1/account`, `POST /v1/account/restore`, `DELETE /v1/account/session`). The token is alive: **keep the session**, **degrade silently** (account-bound features act as offline), and let the UI offer **restore** (a fresh code through `POST /v1/account/codes`, then `POST /v1/account/restore`; `GET /v1/account` gives `deletionScheduledFor`). **The watch keeps its upload queue** (rule 5; this row is the spec for the watch repo). Never a `401`: `401` means the token is dead. |
| `no_credits` | 402 | no | Generation intake: route to the buy-credits screen. |
| `plus_required` | 402 | no | A Plus-only feature (cloud sync) without an active Plus. Turning sync **off** (`PUT /v1/sync/enabled {enabled: false}`) needs no Plus. **Degrade silently**: the client shows a passive "available with Plus", never an error screen. The client branches on `code`, so sharing 402 with `no_credits` is safe. |
| `unknown_pack` | 400 | no | Refresh pack list; bug if it persists. |
| `invalid_intake` | 400 | no | Generation form: field-level errors from `details`. |
| `generation_failed` | 200 job / — | no | Retries exhausted. **User is not charged.** Show the plain failure copy; `details.validatorErrors` is for logs, not UI. |
| `rate_limited` | 429 | yes (after `details.retryAfter`) | Back off; show "try again in a moment". On `POST /v1/account/codes`, `/session` and `/restore`, `details.retryAfter` (seconds) is set for every cause: the 180 s resend cooldown, the hourly cap per email, the daily ceiling (seconds to 00:00 UTC, can be hours: show "try later", not a countdown) and the per-client limiter. |
| `daily_ceiling_reached` | 429 | no (today) | Per-account daily generation cap. Show when it resets. |
| `sync_not_enabled` | 409 | no | Sync is off for this account — offer the toggle. |
| `no_snapshot` | 404 | no | Nothing pushed yet — treat as "cloud is empty", not an error. On `PUT /v1/sync` it means `If-Match` named a revision while nothing is stored: the first upload sends `If-Match: "0"`. |
| `revision_mismatch` | 412 | yes (after merge) | Body carries `code`, `message` and the server snapshot (`revision`, `storedAt`); run union-by-session-id merge, re-PUT with the new `If-Match`. |
| `snapshot_too_large` | 413 | no | Payload over the server cap (a server setting); nothing is written. `PUT /v1/sync` answers it before parsing the body. Surface a real message; rare. |
| `contract_version_unsupported` | 400 | no | `X-Contract-Version` names a major the server does not support. **Degrade silently** for account features; prompt "update the app" only where the user explicitly invoked a remote action. |
| `health_consent_required` | 400 | no | `constraintsText` was sent without `healthDataConsent: true` — client bug; the consent gate should make this unreachable. |
| `consent_required` | 400 | no | A checkout request arrived without an accepted express-consent record (`consent.accepted` is not `true`). Client bug — the purchase screen must not enable the buy action before the user ticks it. |
| `not_implemented` | 501 | no | The endpoint is in the contract but its handler is not built yet (the backend bootstrap answers every not-yet-built operation this way). **Degrade silently** — act as offline. |
| `invalid_pairing_code` | 400 | no | Account → Devices claim form: "that code is wrong or has expired — check the watch for a fresh one". One answer for an unknown, expired or already-claimed code (no oracle). |
| `pairing_expired` | 410 | no | Watch only: the pairing it polls is gone (expired, already delivered, or unknown). The watch offers a one-tap renewal that opens a new pairing and shows the new code; it never renews on its own and never shows an error screen. |
| `provider_unavailable` | 502/503 | yes | LLM/payment provider is down. **Degrade silently** for background calls; "try again shortly" for a foreground generation. On `POST /v1/account/codes` (the mail could not be sent) it is a **foreground** answer: "try again shortly", not silent; no code was stored and the per-email and per-tenant counters were given back (only the per-client limiter stays charged). |
| `internal` | 500 | yes | Generic. Log with any request id from `details`. |
| `backend_unavailable` | — (client-only) | yes | No `VITE_BACKEND_URL`, offline, or transport failure. This is the **default state today**. Callers act as the offline free app. Never on the wire, so it is not in the OpenAPI `Error.code` enum. |

## Rules

1. **`unauthorized`, `session_expired`, `account_deletion_pending`, `provider_unavailable`, `backend_unavailable`, `unknown_tenant`, `not_implemented` and `plus_required` are in `DEGRADE_SILENTLY`** — the app must be exactly as usable as if the account never existed. No error screen, no toast, no nag. (`unknown_tenant` also gets a loud console log — it's a build-config bug, not a user situation. `plus_required` is shown only as a passive "available with Plus". `account_deletion_pending` keeps the session and shows only a passive pending-deletion banner with a restore action. `invalid_code` is **not** in this set: it is a form error.)
2. **`generation_failed` ⇒ the credit is refunded server-side automatically** before the job reaches terminal state. The client shows failure copy and offers a retry that costs a (refunded) credit only when the user acts.
3. **`details` never contains PII or secrets.** Validator error lists (equipment ids, field paths) are fine; user free-text, tokens, provider keys are not.
4. New codes are a **contract change** — add here, bump `openapi.yaml` `info.version`, add the value to the OpenAPI `Error.code` enum and to `types.d.ts`, add it to the client's `errors.js` if it changes behaviour, and log it in `CHANGELOG.md`. The three lists (this table, the enum, `types.d.ts`) are kept identical, with `backend_unavailable` the one client-only exception; the contract lint fails otherwise.
5. **The watch client (`gym-rutina/amazfit`) reads five codes its own way.** `unauthorized` on a device token means the device was revoked (or the account deleted): the watch wipes its token, bundle, history and upload queue and returns to onboarding. `plus_required`, `sync_not_enabled`, `no_snapshot` and `account_deletion_pending` on watch calls block new sessions but **keep** the upload queue — nothing recorded on the watch is dropped until the server lists its id in `accepted`. (Under `account_deletion_pending` the account is only scheduled for deletion and can still be restored, so the watch keeps its queue for the whole grace.)
