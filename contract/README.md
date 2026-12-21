# contract/ — the client ⇄ backend contract

The single source of truth for what the public PWA (`gym-rutina/basic-fit`) and
the private multi-tenant backend (`gym-rutina/backend`; its account, devices and watch operations are built against this contract and deployed to staging) say to each other. It
lives in the **public** repo; the backend is to vendor it with `git subtree`.
The Zepp OS watch app (`gym-rutina/amazfit`, contract ≥ 0.4.0) is a second
consumer of the `devices` and `watch` operations and vendors `contract/` the
same way, from the same `contract-dist` branch.

| File | What it is |
|---|---|
| `openapi.yaml` | The HTTP contract (OpenAPI 3.1). `info.version` is the contract version. |
| `errors.md` | The closed error-code taxonomy both sides branch on. |
| `types.d.ts` | TypeScript mirror of the wire shapes (hand-maintained). |
| `CHANGELOG.md` | One entry per contract version. |
| `rutina-core/` | **Generated** copy of the shared rutina validator + its JSON schema (see below). Do not edit by hand. |
| `session-core/` | **Generated** copy of the shared session logic: next-day rotation, session reducer, exercise key (see below). Do not edit by hand. |

Nothing in here is a secret, a credential or a live URL. `servers:` in
`openapi.yaml` is a placeholder host that cannot resolve.

## Versioning (SemVer)

`openapi.yaml` `info.version` follows SemVer and every change is logged in
`CHANGELOG.md`:

- **PATCH** — wording, descriptions, examples; no shape change.
- **MINOR** — backwards-compatible: a new endpoint, a new optional field, a new
  error code, refining an operation marked `x-status: draft`.
- **MAJOR** — anything an existing client or server would break on: removing or
  renaming an endpoint or field, tightening a request shape, changing the
  meaning of a code.

The client sends **`X-Contract-Version: <major>`** on every request (today `0`).
A server that does not support that major answers **`contract_version_unsupported`**
(HTTP 400, see `errors.md`); the client degrades silently for account features and
only asks the user to update the app where they explicitly invoked a remote action.

**While the major is 0** (today) the levels above shift down by one: a breaking change
bumps MINOR, not MAJOR. `0.5.0` removed `POST /v1/account` and replaced the
password sign-in with email codes, and it is still `0.x`; the client keeps
sending `X-Contract-Version: 0` and its `CONTRACT_MAJOR` stays `'0'` until a
`1.0.0` is cut.

The server's version guard compares only the **major** of the header: `0` (what
the PWA sends), `0.4.0` (the watch) and `0.5.0` are all served, and there is no
guard on the minor inside 0.x. Compatibility inside 0.x therefore rests on
**deployment order**: the backend is deployed before any client build that uses
a new or changed operation (a client ahead of its backend meets
`404 invalid_request`). There is no dual-support period and no version
negotiation.

New error codes are a contract change: add the row to `errors.md`, the value to
the `Error.code` enum in `openapi.yaml` and to `types.d.ts`, then bump the version.

## Order of a cross-cutting change

1. **Public repo first.** Change `contract/` (and the client code that consumes
   it) in a pull request to `gym-rutina/basic-fit`. The contract tests in
   `scripts/contract/` must pass: the OpenAPI file parses, every `$ref`
   resolves, the three error-code lists agree, the shipped report builder
   conforms to `ClubEquipmentReport`, and `rutina-core/` and `session-core/`
   are not stale. If a source behind a generated core changed, run
   `npm run build:contract` and commit the regenerated `rutina-core/` and
   `session-core/` before the subtree split; a stale copy fails the drift tests.
2. **Then the backend pulls it** with `git subtree pull` (below) and adapts its
   handlers; the backend's own tests assert that its responses and its accepted
   request bodies match the vendored contract.
3. The backend never edits `contract/` in its own tree; a change needed there
   starts at step 1.
4. **Deploy in the same order** (deployment order, see Versioning): backend
   first, then the client build that uses the new operations.

## How the backend vendors `contract/` (git subtree)

A subtree of a *subdirectory* needs a split branch: pulling the repo's `main`
would vendor the whole client under `contract/`. So the public repo publishes a
branch that contains **only** `contract/`:

```bash
# in the public repo, after the contract change is committed
git subtree split --prefix=contract -b contract-dist
git log --oneline -1 contract-dist        # record this hash in the backend PR

# in the backend repo — first time (the public commits may not be pushed yet,
# so the first add can use a local path)
git subtree add --prefix contract <path-to-the-public-repo> contract-dist --squash

# in the backend repo — every later bump, from the pushed public repo
git subtree pull --prefix contract https://github.com/gym-rutina/basic-fit contract-dist --squash
```

## `rutina-core/` — one validator, never a fork

The backend validates generated rutinas with the **same** validator the client
ships (`scripts/lib/rutina-validator.js` + `data/schema/rutina.schema.json`).
Those files live outside `contract/`, so a subtree split would not carry them.
`scripts/build-contract.js` therefore emits a copy under `contract/rutina-core/`:

```bash
npm run build:contract      # regenerates contract/rutina-core/
```

The validator is byte-identical to the original except for the one `require`
that points at the schema (it sits next to the validator in the copy). A vitest
drift test regenerates the copy in memory and fails if the committed files differ,
so after changing the validator or the schema, run `npm run build:contract` and
commit the result. The generator uses only `fs` and `path`: it adds no dependency.

## `session-core/` — one session logic, never a fork

The watch and the backend must pick the next training day, update a session and
build exercise keys exactly as the PWA does. The sources live in `app/src/lib/`
(`nextDay.js`, `exerciseKey.js`, `sessionReducer.js`), outside `contract/`, so a
subtree split would not carry them. `scripts/build-contract.js` emits a
**generated** CommonJS copy under `contract/session-core/` (no dependencies; the
PWA never imports from it):

```bash
npm run build:contract      # regenerates contract/rutina-core/ and contract/session-core/
```

The folder is not edited by hand: change the PWA source, then regenerate and
commit. A vitest drift test regenerates the copy in memory and fails if the
committed files differ; a parity test checks the copy against the PWA modules.
The generator throws if a source gains an `import`, an `export default`/re-export
or a `require`, so the copy stays self-contained.

`session-core/index.js` exports exactly four functions:

| Export | What it does |
|---|---|
| `resolveNextDayIndex` | Picks the next day index from the session history. |
| `sessionReducer` | Applies a session action (set weight, notes, finish, …) and returns the new session. |
| `exerciseKey` | Stable key of an exercise, used to match exercises across sessions. |
| `slugifyExerciseName` | Name normalisation used by `exerciseKey`. |

`createSession` (it needs a uuid) stays in the PWA and is not part of the core.

Consumers: the **watch** app (`src/lib/core.js` re-exports from the vendored
copy) and the **backend** (`exerciseKey` for `GET /v1/watch/bundle`).
