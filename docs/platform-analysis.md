# Platform analysis: where it is fragile

Dated 2026-12-24, at `dev` `61eadd81`. The map is
[`platform-map.md`](platform-map.md); read it first.

> **Shipped-state check, 2026-12-28** (added by agent-009 on delivery; the text
> below is as written at `61eadd81` on 24 Dec). Five items moved. On `dev`
> `4c6597a8`:
>
> - **§1.1 and §1.2 no longer hold as written.** A drizzle store exists
>   (`packages/auth/src/drizzle/store.ts`, re-exported from `./drizzle`, wired in
>   `products/erp/packages/db`) with a real-Postgres race suite
>   (`packages/auth/src/drizzle/race.test.ts`), and a deployable Worker entry
>   exists (`products/erp/api/src/index.ts`, #162 7A/7B). What survives of the
>   finding is narrower: anything the adapter's own suite does not cover is still
>   proven only against the in-memory fake.
> - **§1.3 is fixed in code, not in a decision.** `rotateRefreshToken` writes
>   `idle_expires_at = least(<new idle>, absolute_expires_at)` inside the
>   rotation's own transaction (`packages/auth/src/drizzle/store.ts:366`) and the
>   service passes `nextIdleExpiry(session, at)` (`service.ts:235,245`), so idle
>   slides on refresh, bounded by the absolute window. `packages/auth/src/drizzle/race.test.ts`
>   pins both halves of that: the slide on rotation and the clamp to the absolute
>   expiry (the test named "moves the session's idle expiry on rotation, clamped to
>   the absolute expiry", `race.test.ts:593-630`). An earlier draft of this block
>   said no test pinned it; that was wrong.
> - **§3.5 half moved.** `products/erp/api/src/modules/` now exists, with a
>   registry (#174); `products/erp/api/README.md` still calls the surface an
>   empty placeholder whose `global.css` lands there.
> - **§8's fleet numbers are 24 Dec**: live state is #226, with 52 open issues and
>   11 open PRs at this read. Pinned again 00:14 EET 29 Dec at `dev`
>   `fdb82d75`: 49 open issues and 3 open PRs (#328, #179, and draft #246) out of
>   205 opened, 180 merged to `dev` and 22 closed unmerged.
> - **§4.1 is redacted in this copy.** The finding stands and the evidence is the
>   author metadata of the commits it names, which anyone with the repo can read;
>   the address itself is not reproduced here, because repeating it in a new file
>   is the exposure the finding is about.


How to read this: every item is tagged **[verified]** (I read the file or ran the
command, and the file:line is given) or **[inferred]** (reasoned from what is
there, not observed). Nothing here is a defect report against a person; each
item is a place where the repo will mislead its next reader, and each one says
which of the operating rules it is an instance of.

## 1. Load-bearing, and not proven

### 1.1 There is no store, so the atomicity contract is a comment [verified]

`packages/auth/src/ports.ts:9-24` states what every adapter owes: a conditional
upsert per throttle counter, a rotation conditional on the row still being
current, a session creation that locks the identity row and re-checks status and
security version, a password write conditional on that version. The only
implementation is the in-memory store in `testing.ts:42`, where each of those is
one synchronous step. `packages/auth/src/drizzle/index.ts:2-4` says
`createAuthStore(db)` "lands with the migration after Khaled approves the schema
draft", and `products/erp/packages/db/src/index.ts` re-exports the schema only.
Issue #10 stays open for exactly these criteria.

Why it bites: the hardest invariants in the system (refresh reuse, rotation
races, rehash vs reset) are asserted against a store that cannot lose a race. The
unit tests are real, but the subject cannot contend, so they prove the service
logic and not the system. This is the "a green that cannot fail" rule at the
level of the whole package: the test exists, the adversary does not.

What would settle it: the drizzle adapter plus the real-Postgres race suite the
plan already specifies (§8.2). Nothing else in this repo is worth more.

### 1.2 Nothing runs [verified]

No `serve()`, no Worker `fetch` export, no runtime entry anywhere in the tree.
`products/erp/api/src/index.ts:4-6` says the server entry lands with the
migration. `products/erp/web/vite.config.ts:17-26` proxies `/api` to
`localhost:8787`, where nothing listens. So behaviour can only be established by
a test, and a newcomer cannot poke the system to learn it. That is a state, not a
fault, but it sets the bar: every claim needs its proof attached, because there
is no second way to find out.

### 1.3 The idle timeout never slides [verified]

`service.ts:132` sets `idleExpiresAt` once, at session creation. The only other
uses are comparisons (`:189` in refresh, `:287` in `requireAuth`). Nothing
extends it on refresh or on use, and `grep idleExpiresAt` over the tree returns
no writer besides those two creations (`signup/service.ts:115` is the same
pattern). So "idle 30 days" (`rules.ts:8`, plan §10 Q2) behaves as a fixed
30-day cap, and the 90-day absolute (`rules.ts:9`) is unreachable in practice.

No test asserts either reading, so the current behaviour is not pinned and the
documented one is not tested. If idle is meant to slide, active users are signed
out on day 30. If it is meant to be fixed, then the constant, the column name and
the plan all say otherwise. Either way this is a decision nobody has written
down, and it is the textbook "pin the premise rather than loosen the assertion"
case: the missing test is "refresh moves `idleExpiresAt` forward by exactly the
idle window".

Whether books slides it, I did not check: the finding stands on the repo's own
words.

### 1.4 The web cannot refresh [verified]

`packages/auth/src/hono.ts:294` refuses a web refresh without
`x-requested-with: XMLHttpRequest`. The mutator sets `authorization`,
`accept-language` and `content-type`, and nothing else
(`packages/api-client/src/mutator.ts:67-80`). No file under `products/erp/web`
calls refresh at all: only the generated client mentions it. Access tokens last
15 minutes (`rules.ts:7`), the route guard reads the memory-only token
(`web/src/lib/session.ts`), and `_authenticated.tsx` redirects when it is
absent. So a reload signs the user out, and a client that did try to refresh
would be refused with a 403.

The rotation logic, the grace window, the cookie discipline and the cookie-parity
test are all real work with no reachable caller. Same rule as 1.1, one level up:
a check nobody has watched succeed is as unproven as one nobody has watched fail.

### 1.5 The books characterisation suite is not in CI [verified]

`pnpm-workspace.yaml` globs `products/*/*`, `products/*/packages/*` and
`packages/*`. `tests/` is outside it, so `turbo run test` never reaches
`tests/auth-characterisation`, and `ci.yml` runs no step for it. It needs a books
checkout, a local Postgres, a Neon HTTP shim and two books servers
(`rig/run.sh`). The suite is honest about its skeleton state
(`README.md:111-113` prints an explicit not-run failure rather than passing), but
"S0 measured 28/28 against books on 2026-12-22" is now a claim with no re-check,
and it will stay true in the README while the ERP side moves.

### 1.6 The unmapped-code guard cannot fire where it matters [verified]

`packages/hono/src/utils/handle-result.ts:31-36`: the guard throws only when
`NODE_ENV` is `test` or `development`, and "production keeps the old
behaviour". The defect it was written for (#1473: a 500 whose body names a domain
code the route cannot answer) is therefore still reachable in production by
construction. No existing test reaches that branch; one would have to set
`NODE_ENV` to production itself to try. The trade is defensible, a guard must not
fail a live request, but the honest statement of what it buys is "we would catch
this in a test", not "this cannot happen". The
stronger cure is an assertion that the error map is complete for the codes a
route can return, which is a compile-time or table-driven check, not a runtime
one.

## 2. Boundaries claimed but not enforced

### 2.1 CODEOWNERS enforces nothing it is credited with [verified]

`.agents/rules/30-boundaries.md:8` says the arrows are "Enforced by
`packages/lint-config` and CODEOWNERS, not convention". `.github/CODEOWNERS`
assigns all twelve path groups to one login, `@avuny`. It is a review-request
mechanism, not a boundary check, and with a single owner for every path it cannot
express the per-package single-ownership the rules describe. Branch protection,
which would give it teeth, is recorded as not yet enabled
(`docs/memory/board.md:33`). Of the two named enforcers, one does a different job
and the other is off.

### 2.2 The host and feature lint presets are never installed [verified]

`packages/lint-config/boundaries.mjs` exports `apps` and `features`. Only `webUi`
and `mobileUi` are imported by a real config
(`packages/web-ui/eslint.config.js:7`, `packages/mobile-ui/eslint.config.js:7`).
`products/erp/web/eslint.config.js:1-5` is the root config alone, so in the only
host that exists, "hosts never import primitives" and "only `*-api.ts` imports
the client" are conventions. The subtle part: `boundaries.test.mjs` imports
`apps`, so the preset is proven to work and proven not to be installed.

### 2.3 D-0003 says dist; the UI packages ship source [verified]

D-0003 rules that compiled packages export `dist/` and that a package needing
source exports "names the exception in its own decision record before landing".
`@avuny/web-ui` and `@avuny/mobile-ui` export `./src/*`
(`packages/*/package.json`), and `packages/web-ui/MIGRATION.md:39` says so on
purpose. No decision record names the exception. With `"outputs": []` on every
task in `turbo.json`, the `^build` ordering D-0003 argues for is decorative:
nothing is cached, and consumers read source.

### 2.4 Two error envelopes, no stated default [verified]

`@avuny/contracts` + `@avuny/utils` + `@avuny/hono` implement
`{success: true, data}` / `{success: false, type, code, message}`.
`@avuny/auth` implements `{error, messageKey, msg}` and returns bare success
bodies. The api serves the auth shape; the contracts package documents the other
one; the client accepts both. A newcomer adding an endpoint has three precedents
and no rule that says which. This is a contract layer contradicting itself in the
one place the repo insists on a single home per fact.

## 3. Where two parts disagree

### 3.1 The error-copy rule is written twice, in opposite directions [verified]

`.agents/skills/headless-features/SKILL.md:54-55`: "show the server-localized
message via `parseApiError`; never map error codes to frontend text".
`docs/frontend-standards.md:102-103` (§3.6): "Code→messageKey mapping is the
default; server message is detail, not copy". Both are current. The code follows
the second: `web/src/features/auth-module/auth-api.ts:30-48` maps thirteen server
codes to host keys and never reads `msg`, while the api keeps filling `msg` per
request locale (`app.ts:131-135`) for nobody. Two live documents give every
frontend agent opposite instructions, and both are being obeyed.

### 3.2 The shared identifier schema forbids what the ruling requires [verified]

`packages/contracts/src/common/schemas.ts:8-13` defines `IdentifierSchema` as
trim, lowercase, `.email()`, "strictly accepting valid emails". D-AUTH-06 rules
that infrastructure accepts email, phone and username, and `@avuny/auth`
implements exactly that (`rules.ts:34-42`). The shared schema has no consumer
today, which makes it a trap rather than a bug: the first module that reaches for
the obvious shared identifier schema silently drops phone and username, and the
divergence log will say the platform approved the opposite.

### 3.3 One status, two meanings, and the contract names one [verified]

`signInRoute` declares 403 as "Account suspended" (`hono.ts:87`). The origin
check returns 403 with `INVALID_CREDENTIALS` (`hono.ts:253-261`), and the
frontend maps `INVALID_CREDENTIALS` to a generic sign-in failure while
`ACCOUNT_SUSPENDED` gets its own copy (`auth-api.ts:30-44`). The generated client
therefore tells a frontend that a 403 on sign-in is a suspension. A CSRF-origin
refusal and a suspended account are the same status with the same declared
meaning and different causes. Two causes behind one code is the "pin the premise"
failure one level up.

### 3.4 The frontend skill's inventory is not in the repo [verified]

`SKILL.md:31-36` tells every module to use, never rewrite, nine shared helpers.
Two exist (`useCursorOptions`, `useCreateOption` in `web-ui/blocks/form`), one
exists in another form (`useListState` as a framework-free function in
`api-client/src/list-state.ts`), and six are named only in documents:
`useStepBackOnEmptyPage`, `useServerAction`, `useConfirmAction`, `useAbilities`,
`usePaginationCopy`, `useAsyncComboboxCopy`. `docs/patterns/shared-hooks.md:3-5`
says they are created once in a product features `shared/`, and no product
features package exists yet. A newcomer following the skill searches for six
files that are not there, then either invents them (against the rule) or stops.

### 3.5 The api's own guidance describes a different surface [verified]

`products/erp/api/README.md` calls it an "Empty surface placeholder" whose
"`global.css` theme values land here"; an API has no `global.css` and the surface
serves seven paths. `products/erp/api/AGENTS.md` points at `src/modules/`, which
does not exist. The rules say the nearest `AGENTS.md` is the first thing to read;
the one for the most-touched surface is wrong.

## 4. Identity: the record that a PR cannot repair

### 4.1 The owner's personal email is in the public history [verified]

Four commits on `dev` are authored `avuny <owner personal address, redacted on ship>`: the initial
commit and the merges of #1, #2 and #4. `.agents/rules/00-identity.md:1-3` exists
to prevent precisely this ("public repo: commit metadata must not publish
personal email"), and the exposure predates the rule. Removing it means rewriting
public history, which is the owner's call alone.

### 4.2 One bot identity, two author emails [verified]

`avuny-agent-011[bot]` authored 20 commits as `011@avuny.bot` and 2 as
`365634341+avuny-agent-011[bot]@users.noreply.github.com`; 030, 032 and 037 show
the same split. Commits bind to an account by email, so the `@avuny.bot` ones are
not linked to the bot that made them. The rule that a record must distinguish the
owner from an agent assumes the record can distinguish one agent from itself.

### 4.3 Sixteen PRs are authored by the owner login [verified]

`#1, #2, #7, #8, #17, #25, #26, #27, #29, #32, #33, #34, #41, #42, #45, #48`.
Board memory explains it (013 had no bot identity then) and the posts are signed
in text, which is the shared-login scar exactly: those sixteen cannot be told
apart from the owner's own work without reading each one.

## 5. The check that enforces the documents

`scripts/guidance-check.mjs` does fire when broken: a broken relative link and a
duplicate rule heading both fail it, verified by mutating a copy of the tree. Its
silence is therefore meaningful for those two checks, which is more than most
repos can say.

One real defect: it counts lines as `text.split("\n").length` (`:20`), so a file
with a trailing newline counts one line more than `wc -l` reports. Verified by
mutation: a 120-line rule file with a trailing newline fails with "121 lines >
budget 120", and the same 120 lines without a final newline passes. The
documented budget is therefore "<120 lines", not "<=120", and the honest fix is
to count what `wc -l` counts. Its link check is relative-path only and ignores
anchors, so `#section` targets are unverified.

## 6. Traps for the next reader

- `unwrapBody` (`auth-api.ts:54-64`) decides whether a response is wrapped by
  sniffing for `data` plus a list of field names. The `*-api.ts` file is meant to
  be the one place that knows the client shape; here it guesses it, and no test
  covers the guess.
- `const parsed = { success: true as const, data: c.req.valid("json") }`
  (`hono.ts:251`, again at `:304`) reads like validation handling and is not:
  `success` is a literal `true`. Branches that can never take the other path are
  how a reviewer comes to believe a check exists.
- The 403 with two meanings (§3.3) will be read as "suspended" by the next
  frontend that handles it.
- `pnpm test` at the root says nothing about `tests/auth-characterisation` or
  `tests/postgres`, and both are the suites that prove the risky things.

## 7. What is strong, and should not be "improved"

- `postgres.yml`: proves the no-op first, then proves a real throwaway migration
  applies, then proves the re-run is a no-op, then proves the skip without
  `DATABASE_URL`, each by grepping the step's own output. That is the "assert the
  vacuity" rule implemented properly, so the day the world changes, the job says
  so.
- `ports.ts:9-24`: the obligations an adapter owes are written where the adapter
  author will read them, down to the SQL shape. Nobody can implement it and claim
  they did not know.
- `handle-result.ts`: `Partial<Record<...>>` plus an unmapped-code guard is the
  cure for a real books defect, and the comment names the issue.
- `docs/decisions/auth-divergence-log.md`: every difference from books has an id,
  a measurement and a ruling. It is the reason the auth code can be trusted at
  all.
- `docs/versioning.md`: proof first, bump after, partial proof earns a partial
  bump, in-memory proof earns none. The strongest document in the repo.
- The comment culture: rulings and books issue numbers sit next to the code they
  constrain (`#1641`, `#1685`, `D-AUTH-05`, `D-AUTH-07`), so the next reader
  inherits the reason and not only the shape.

## 8. Not verified from here

- Branch protection on `dev`/`main`: needs admin, and `docs/memory/board.md:33`
  says it is off.
- Whether CI has ever been green on a given head: I read the workflows and ran
  the two dependency-free scripts (`guidance-check`, `decisions-index --check`),
  but did not install the workspace or execute the workflows.
- Whether `pnpm codegen` reproduces the committed `openapi.json` byte for byte.
  I read the pipeline and the snapshot's seven paths, not the run.
- Whether books slides its idle expiry, so §1.3 is stated as an internal
  contradiction and not as a divergence from books.
- Anything about the fleet beyond the GitHub API at 21:57 EET on 24 Dec: 26 open
  issues, 3 open PRs out of 65 opened (60 merged to `dev`), Fleet Sync #6 at
  1,140 comments.

## 9. The three that matter most

1. **§1.1, no store.** The system's hardest invariants are proven against a store
   that cannot contend. Until the adapter and its race suite exist, every claim
   about auth concurrency is a claim about the in-memory fake.
2. **§1.3 and §1.4, the session a user would actually feel.** The idle window is
   fixed at creation, and the client cannot refresh, so a real user is signed out
   on reload and, if active, on day 30. No test says either thing.
3. **§3.1, the error-copy rule.** Two current documents give opposite
   instructions to every frontend agent, and both are being followed. It costs
   one sentence from the owner to settle, and it will otherwise be re-decided by
   whichever agent reads which file first.
