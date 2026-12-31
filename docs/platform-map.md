# Platform map

Dated 2026-12-24, read at `dev` `61eadd81` (655 tracked files, 33.3k lines of
TypeScript, 67 test files). Written for someone arriving cold: what this repo
is, what actually runs, how it is wired, and which of its own documents to
trust. Where a rule, a decision record or the live board disagrees with this
file, that source wins and this file is the bug.

Its companion is [`platform-analysis.md`](platform-analysis.md): where this
shape is fragile, which boundaries are claimed but not enforced, and where two
parts of the repo disagree. Read this first, then that.

> **Shipped-state check, 2026-12-28** (added by agent-009 on delivery; the text
> below is as written at `61eadd81` on 24 Dec, and stays that way). Merges since
> then moved these claims. On `dev` `4c6597a8`:
>
> - **A Worker entry exists.** `products/erp/api/src/index.ts` exports a
>   deployable `fetch` and a cron `scheduled` over a `pg` Pool, composing
>   `createErpApiApp` (#162 slices 7A/7B, closed; #140 dispatcher). "Nothing
>   serves it" and "no runtime entry" no longer hold.
> - **A store exists.** `createDrizzleAuthStore`, `createDrizzleOtpStore` and
>   `createDrizzleSignUpStore` are in `packages/auth/src/drizzle/store.ts`,
>   re-exported from `./drizzle` and wired in `products/erp/packages/db`; the
>   real-Postgres race suite is `packages/auth/src/drizzle/race.test.ts`.
> - **Migrations exist.** `products/erp/packages/db/drizzle/0000_black_micromax.sql`
>   and `0001_audit_append_only.sql`.
> - **`@avuny/hono` has a consumer.** `products/erp/api` depends on it and mounts
>   `requestLogger`; issue #18 is closed.
> - **The erp api serves 11 paths**, not seven (`products/erp/api/openapi.json`).
> - **CI runs more than five things**: plus the CI-tier advisory step, the
>   placeholder-script guard (#160), the versioning guard (#283), build/exports
>   truth (#160) and the db-tools dist/bin proof (#49).
> - **Dated counts and the stale-document list have moved.** At 28 Dec the API
>   reports 200 PRs opened and 52 open issues; `docs/memory/board.md` is dated
>   26 Dec and points at #226; `docs/memory/lanes.md` is dated 28 Dec; and
>   `products/erp/api/AGENTS.md`'s `src/modules/` now exists (#174).
>   `products/erp/api/README.md` still calls the surface an empty placeholder,
>   and the `packages/auth` line now reads 62 files and 10.4k lines.
> - **Counts pinned 00:14 EET 29 Dec at `dev` `fdb82d75`**: 205 PRs opened, being
>   180 merged to `dev` + 22 closed unmerged + 3 open (#328, #179, draft #246),
>   196 branches, 49 open issues. The three buckets sum to the total as written.
>   An earlier line here read 204 opened / 179 merged / 25 unmerged / 3 open,
>   which do not sum, so it is replaced. The "200 PRs opened and 52 open issues"
>   above is an earlier read the same day, kept because that block describes
>   what had moved at delivery; the figures in "What platform is" are the 24 Dec
>   ones and stay as written there.
> - **Live state is #226**, not #6, which is frozen.


## What platform is

One pnpm + Turborepo monorepo for two products, `workout` and `erp`, built by a
fleet of bot agents under one owner. Platform is a clean re-implementation of
[`avuny/books`](https://github.com/avuny/books): before building anything that
has a books equivalent, the books code and its evolution are read and the
proven choice is reused (D-0005, `.agents/rules/30-boundaries.md`).

`main` holds one commit and a ten-byte README. All work lives on `dev`: 65 PRs
opened, 60 merged to `dev`, 73 branches, 26 open issues (counted 2026-12-24).
Nothing is tagged or released: a tag, a push to `main` and a release are the
owner's alone (`docs/versioning.md` §1).

## What exists, and what it is worth

| Area | State | Where to look |
| --- | --- | --- |
| `packages/auth` (43 files, 5.1k lines with tests) | The real thing: sign-in, sessions, refresh rotation, sign-out, `requireAuth`, OTP issue/verify, sign-up, and the schema for ten tables. No store implementation. | `packages/auth/src/` |
| `packages/web-ui` (164 files) | Books `packages/ui` ported used-only: 111 source files, 138 characterisation tests, Storybook board, 4 theme/style tests | `packages/web-ui/MIGRATION.md` |
| `packages/mobile-ui` (42 files) | Same layers on Uniwind. No consumer yet. | `packages/mobile-ui/` |
| `packages/hono` (1.1k lines) | Books router + `handleResult`, with a 506-line spec. No consumer yet; erp/api names it as the dependency to swap (issue #18). | `packages/hono/src/` |
| `packages/api-client` | Fetch mutator, error normaliser, cursor/list-state/form/boundary helpers. Consumed by erp/web. | `packages/api-client/src/` |
| `packages/{utils,zod,i18n,logger,ui-tokens,contracts,messaging,attachment}` | Migrated foundations. `messaging` and `attachment` have no consumer; `contracts` only feeds `hono`; `sync` is a three-file shell with no `src`. | each `AGENTS.md` |
| `products/erp/web` | Real Vite + React 19 app: 4 routes, one feature module (auth), TanStack Query/Router, en/ar, 28 committed captures | `products/erp/web/src/` |
| `products/erp/api` | Hono OpenAPI app factory: 7 auth paths, `/health`, `/openapi.json`, `/docs`. No server entry. | `products/erp/api/src/app.ts` |
| `products/erp/packages/db` | Re-exports the auth schema (D-0006). No migration. | `products/erp/packages/db/src/index.ts` |
| `products/erp/admin`, `products/erp/packages/contracts` | `package.json` only | |
| `products/workout/*` (23 files) | Scaffold only: every file is `AGENTS.md`, `README.md` or `package.json`. Zero source. | |
| `tests/auth-characterisation` (1.6k lines) | The S0 suite: 28 HTTP cases against books, plus a rig. Manual, not in CI. | `tests/auth-characterisation/README.md` |
| `tests/postgres` | Migration step and empty-database checks for CI | `tests/postgres/README.md` |

The whole vertical that exists end to end is one: erp/web sign-in and sign-up
against erp/api, over `@avuny/auth`, with the schema re-exported through
erp-db. Everything else is a package waiting for its second consumer, or a
product waiting for its first screen.

## What runs

- `products/erp/web`: `pnpm dev` starts Vite. `/api` is proxied to
  `http://localhost:8787` with the prefix stripped (`vite.config.ts:17-26`).
- `products/erp/api`: nothing serves it. There is no `serve()`, no Worker
  `fetch` export, and no runtime entry; `src/index.ts:4-6` says the server entry
  "lands with the migration after Khaled approves the schema draft". The proxy
  target above has nothing behind it.
- Database: the ten auth tables are defined in `@avuny/auth/drizzle`, and
  `createAuthStore(db)` does not exist yet (`packages/auth/src/drizzle/index.ts:2-4`).
  No migration file exists anywhere outside the throwaway one in
  `tests/postgres/migrations/`.
- So: every statement about behaviour in this repo is a test claim. There is no
  running system to look at, and no environment in which to see one.

## How the code is wired

Dependency arrows point one way, products to packages
(`.agents/rules/30-boundaries.md`):

```
products/erp/web -> @avuny/web-ui, @avuny/api-client, @avuny/i18n, @avuny/zod
products/erp/api -> @avuny/auth, @avuny/erp-db, @avuny/zod
@avuny/erp-db    -> @avuny/auth/drizzle          (re-export, D-0006)
@avuny/auth      -> @avuny/zod
@avuny/hono      -> @avuny/{contracts,utils,logger,i18n,zod}   (no consumer)
@avuny/web-ui    -> @avuny/{i18n,ui-tokens}
```

`@avuny/auth` is the model the rest should follow: a factory (`createAuthService`)
taking a deps object, internal ports (`AuthStore`, `AuthKeys`), a `./testing`
export with in-memory stores for tests, `./drizzle` for the schema, `./hono` for
routes, and `./contracts` for the client-safe subset. No classes, no DI
container, no secrets held by the package.

Product hosts are thin by rule (`70-frontend.md`): routes, providers, adapters,
env. erp/web follows it closely enough to be a template, with one feature
module that owns every wire shape and every host i18n key for auth.

## Data model

Ten tables, one home (`packages/auth/src/drizzle/schema.ts`): `identities`,
`identity_identifiers`, `password_credentials`, `sessions`, `refresh_tokens`,
`otp_challenges`, `auth_throttle`, `provider_links`, `provider_revocations`,
`audit_events`. Each product composes them into its own database by
re-exporting (`products/erp/packages/db/src/index.ts`), never by redeclaring
(D-0006). Product tables (organisations, memberships) will live in the product
db package beside that re-export.

No migration exists, so the schema is a draft that only type-checks and passes
a shape test. `products/erp/packages/db/src/index.test.ts` asserts each table
export is defined, which proves the export, not the columns.

## Contracts and the wire

This is the part that takes longest to understand, because three shapes coexist:

| Shape | Produced by | On the wire today |
| --- | --- | --- |
| `{ success: true, data }` / `{ success: false, type, code, message }` | `@avuny/utils` `resultToSuccessResponse`/`resultToErrorResponse`, schemas in `@avuny/contracts`, assembled by `@avuny/hono`'s `handleResult` | No. `@avuny/hono` has no consumer. |
| `{ error, messageKey, msg }` | `@avuny/auth/contracts` `authErrorSchema`, thrown by every auth route | Yes, for every auth error |
| `{ success: false, type: "validation", code: "VALIDATION_ERROR", message, errors[] }` | `authValidationHook` (`packages/auth/src/hono.ts:41-59`), matching `apiValidationErrorSchema` | Yes, for every 422 |

Success bodies carry no envelope: `sessionTokensSchema`, a bare `true` for
sign-out, `{ identityId, sessionId }` for `/auth/me`. The frontend's
`parseApiError` accepts all of it (`packages/api-client/src/errors.ts`), which
is why the mismatch does not fail anything today.

The other half of the contract layer is generated: `pnpm codegen` builds the
packages, writes `products/erp/api/openapi.json` from the app factory with stub
deps, then runs Orval into `products/erp/web/src/api`. Both outputs are
committed, and CI fails on any drift, including untracked files
(`.github/workflows/ci.yml:16-29`). Hand-written API types are banned; only
`*-api.ts` in a feature may import the generated client.

## Tests and CI: what a green means

`ci.yml` runs five things on every PR and on pushes to `dev`/`main`: frozen
install, codegen drift, `guidance-check`, `turbo run lint typecheck test`, and
the ui-tokens parity plus AA proof. `postgres.yml` runs an ephemeral
`postgres:16` and proves the migration step in five steps, including that it is
a no-op with no migrations directory and that the test project skips cleanly
without `DATABASE_URL`.

Two suites run outside CI and will not run for you by accident:

- `tests/auth-characterisation` needs a books checkout, a local Postgres, a
  Neon-HTTP shim and two books servers (`rig/run.sh`). Without a target it
  prints an explicit not-run failure rather than passing (README:111-113).
- Nothing else. `tests/` is outside the pnpm workspace, so `turbo run test`
  never reaches either suite.

A green CI therefore proves: the workspace packages typecheck, lint and pass
their unit tests; the OpenAPI snapshot and generated client match the code;
guidance documents respect their budgets and links; the token fixtures pass AA;
the migration step behaves on an empty database. It does not prove that auth
works against a database, because no code in this repo talks to one.

## Conventions the repo actually keeps

Observable in the history, not just in the rules:

- Commits are `type(scope): sentence`, scope naming product or package
  (`ci: prove the Postgres mechanics on dev before anything depends on them`).
- Branches are `bot-NNN/<issue>-<slug>`; PRs go to `dev`; nobody merges their own
  PR (43 of the 60 merge commits name a PR number, and none of those 43 is a
  self-merge). Merge commits are authored by 033 (26), 025 (17), 030 (5),
  005 (5), 037 (3), 021 (1) and the owner (3, the first merges).
- Files and directories are kebab-case; one exported factory per module; ports
  are internal interfaces, never public API.
- Comments carry the ruling and the books issue that produced the code, so the
  next reader inherits the reason rather than the shape (`#1641` hashing,
  `#1685` client IP, `D-AUTH-05` before-proof validation).
- One home per fact: rules in `.agents/rules/`, decisions numbered in
  `docs/decisions/` with a generated index, dated snapshots in `docs/memory/`,
  `AGENTS.md` files as pointers with line budgets enforced by
  `scripts/guidance-check.mjs`.
- Evidence is an exact head plus a run or a capture, never a code read
  (`.agents/rules/10-evidence.md`).

## Documentation that is stale enough to mislead

- `docs/memory/board.md` is dated 2026-12-22 and lists a review queue of
  `#25 -> #8 -> #17`; the open PRs are #74, #62 and #61. It says so about
  itself, which is the only reason it is a cache and not a lie.
- `docs/memory/lanes.md` is dated 2026-12-23 and seats 14 agents; 035 has no
  commits on `dev`, and 013 is described as "coordinator only" with 33 of them.
- `products/erp/api/README.md` calls the surface an "Empty surface placeholder"
  whose "`global.css` theme values land here". An API has no `global.css`, and
  the surface serves seven paths.
- `products/erp/api/AGENTS.md` points at `src/modules/`, which does not exist.

`docs/versioning.md`, `docs/frontend-standards.md`, `docs/books-migration-map.md`
and the auth plan are current and load-bearing; treat them as specifications,
not history.

## Reading order for a newcomer

1. `AGENTS.md`, then the nearest nested one for the path you will touch.
2. This file, then [`platform-analysis.md`](platform-analysis.md).
3. `.agents/rules/10-evidence.md` and `.agents/skills/review/SKILL.md`: they
   define what counts as done here.
4. `docs/plans/auth-build-plan.md` §4 (security rules) and §6 (data model) if
   you are touching auth, which is where almost all the code is.
5. `docs/frontend-standards.md` before any screen.
6. Fleet Sync #6 for live state. Nothing else in `docs/memory/` is current.
