# @avuny/test-support

Shared test rig shapes for the platform testing standard (#84),
ported books-first from books `a5915c8f`. Test-only: production code
never imports this package. Products and packages depend on it from
their test setup; it imports no product code.

Slice 1 (this package as landed) is the skeleton: the shapes that
need no decision and no database. The integration rig (S2) stays
gated on decision 1 + the runtime-driver ruling; CI wiring of the
expensive tiers is S4. Nothing here claims a rig exists yet.

## Tier contract

- **Unit** — `*.test.ts`, vitest, fakes/no DB. The unit env points
  at a database host that resolves nowhere (`unitTestEnv`), so a
  unit spec that quietly queries fails instead of passing.
- **Integration** — `*.int.test.ts`, real app + real Postgres via a
  `test:int` script, never in the default `test` graph. Entry goes
  through `requireTestDatabaseUrl`, which refuses anything that is
  not obviously a dedicated test database.
- **E2E** — `*.e2e.ts` (never `*.spec.ts`, so vitest cannot pick
  them up), Playwright, own user per test, OTP read from the capture
  sink. Product harnesses spread `playwrightDefaults` into their
  own config; the harness itself stays with the product (#115
  erp/web first) so there is no duplicate harness.
- **Captures** — real app + real test DB, EN/AR × light/dark,
  exact-head artifact, human-inspected, no pixel-diff (S5).

Capture, never send: no tier has a real message sender. The
`createCaptureSink` shape records what the app tried to deliver.

## Safe-database guard

`assertSafeTestDatabase` / `assertLocalTestDatabase` /
`assertServerReportedTestDatabase` port books' guard: test/e2e name
segment required, local host required (remote only behind explicit
`TEST_DB_ALLOW_REMOTE=1`, and never for fixture writers), and the
server-reported `current_database()` re-checked before any schema
drop. Every future reset/seed helper must pass this guard first.

## CI tiers (proposal, rule landed — wiring is S4)

`decideCiTier` is books' `scripts/ci-tier.mjs` rule adapted to
platform paths, as a tested pure function:

- Ready PR on dev/main, push to main, dispatch, nightly: **full**
  matrix on the exact head that merges.
- Draft PR / dev push: **affected** tier only; docs/light paths
  (web/mobile surfaces, ui/i18n/config packages) skip the expensive
  tiers while iterating.
- Docs-only PR: docs tier.
- Unclassified, shared-package, workflow or root-config paths fail
  safe to the full expensive tier. No diff to classify also fails
  safe.
- Unit lint/typecheck/test (`verify`) run in **every** tier. This
  rule tiers only the expensive integration/e2e jobs once they
  exist (S4); it must never weaken `verify`. Draft-vs-ready
  evidence is named in PR bodies.

## Books base: TAKE / FIX / ABANDON

- **TAKE** — safe-DB guard (name segment + local host + strict
  no-escape-hatch form); capture-sender message kinds and
  `lastOtp`/`lastInvitation` assertions; unit-points-at-nothing env;
  ci-tier two-shape rule with fail-safe classification; Playwright
  defaults (fullyParallel own-user, forbidOnly/retries/workers
  CI-gated, named action/navigation timeouts, 90s/15s budgets).
- **FIX** — one shared `packages/test-support` home instead of
  books' per-app test-support copies, which drift (D-0008);
  capture sink as a factory, not a class (platform clean-code rule);
  ci-tier as a typed pure function with tests instead of a workflow
  script matching strings.
- **ABANDON** — Neon HTTP proxy + wsproxy shapes and their
  `*.localtest.me` hosts, and lowered SCRAM iterations: both exist
  only for books' sessionless production driver, which platform has
  not chosen. dotenv file loading (`.env.test` layering) until a
  product server env contract exists to load; the precedence rule
  (shell/CI > test file > committed defaults, never a real `.env`)
  is recorded in `test-env.ts`. Outbox-file capture append until a
  second out-of-process consumer proves the shared shape.
- **NEW** — `assertServerReportedTestDatabase` as a driver-free
  check (books re-checks inside its reset helper; platform has no
  driver yet, so the check is separated for the S2 rig to call).

## Not proven by slice 1

No integration rig, no Playwright run, no CI job consumes
`decideCiTier` yet, and no product imports this package. Those are
S2–S5 of #84, each with its own exact-head proof. The proof for
this slice is this package's own unit tests at the PR head.
