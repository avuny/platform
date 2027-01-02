# @avuny/test-support

Shared test rig shapes for the platform testing standard (#84),
ported books-first from books `a5915c8f`. Test-only: production code
never imports this package. Products and packages depend on it from
their test setup; it imports no product code.

Slice 1 landed the skeleton: the shapes that need no decision and
no database. Slice 2a wires the CI-tier rule into CI as an
advisory reporter (below) and records the remaining slice
criteria. The integration rig (S2 proper) stays gated on the
runtime-driver ruling (#165; decision 1 ruled 2026-12-25);
gating the expensive tiers is S4. Nothing here claims a rig
exists yet. First consumer: `products/erp/web` spreads
`playwrightDefaults` into its Playwright config.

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
  exact-head artifact, human-inspected, no pixel-diff (S5). The
  matrix itself is shared code, not per-harness convention:
  `captureMatrix()` in `src/capture-matrix.ts` yields the four
  locale/theme entries with direction and capture naming
  (`captureFileName`), unit-tested so a dropped combination fails
  a test instead of a review. Harnesses iterate it; erp/web smoke
  is the first consumer.

Capture, never send: no tier has a real message sender. The
`createCaptureSink` shape records what the app tried to deliver.

The naming contract is guarded, not just documented (#300):
`classifyTestFile` / `checkTestTierPaths` in `src/test-tier.ts`
classify every tracked file, and `scripts/check-test-tiers.mjs`
runs in CI verify, failing on drift — `*.spec.*`,
`*.integration.test.*`, hybrid suffixes, `*.e2e.ts` outside an
`e2e/` directory. Drift shapes are matched on every code
extension the runners can discover (`ts|tsx|mts|cts|js|jsx|mjs|cjs`),
so a drifted suffix cannot evade the guard by changing only its
extension; the clean tier suffixes stay exactly as contracted
above (e.g. `*.test.jsx` is drift, not unit tier). The jobs package's three
`*.integration.test.ts` files predate the contract and are
allowlisted debt (owner avuny-agent-015, #140): printed by the
guard, never counted as clean integration tier, and a stale
allowlist entry fails too, so the list only shrinks. The guard
classifies tracked files only (`git ls-files`): in CI that is the
whole tree, but run locally it does not see an untracked drifted
file — commit (or at least `git add`) before trusting a local pass.

## Safe-database guard

`assertSafeTestDatabase` / `assertLocalTestDatabase` /
`assertServerReportedTestDatabase` port books' guard: test/e2e name
segment required, local host required (remote only behind explicit
`TEST_DB_ALLOW_REMOTE=1`, and never for fixture writers), and the
server-reported `current_database()` re-checked before any schema
drop. Every future reset/seed helper must pass this guard first.

## CI tiers (rule landed; advisory wiring S2a, gating S4)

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

S2a adoption: `.github/workflows/ci.yml` runs
`scripts/ci-tier.mjs` (thin shell over `parseCiTierEnv` /
`formatCiTierSummary` in `src/ci-tier-cli.ts`, unit-tested) on
every PR and dev/main push, classifying the real diff and
writing the decision to the job summary. It gates nothing and
adds no job; it proves the rule end-to-end on real diffs before
S4 lets it gate expensive jobs. An unreadable diff classifies as
empty and fails safe to the full expensive tier in the report.

## CI affected resolution (#84 CI cure; workflow switch is Khaled T3)

`resolveCiAffectedBase` cures the silent-empty affected step:
the workflow's hard-coded `--filter='...[origin/dev]'` resolves
0 packages on a push to dev (HEAD *is* `origin/dev`), so the
step passed having run nothing. The helper returns the real
base — PR: `origin/<baseRef>`; push: the event before-sha
(missing: `HEAD^`; zero/malformed: full suite); dispatch and
schedule: full suite — and `assertResolvedPackages` fails loud
when a filter resolves zero packages on a non-docs diff
(docs-only may resolve zero). `scripts/ci-affected.mjs` is the
thin shell (`CI_AFFECTED_*` env + changed-file list in,
shell-quoted `mode`/`base`/`filter`/`reason` assignment lines
out — safe to `eval`, prose `reason` included; only Markdown
counts as docs-only, so code under `docs/` still fails loud).
The PR base ref is validated against the full Git ref grammar
(`isValidBaseRef`): a malformed ref — `dev//branch`, `dev/`,
`dev/.hidden`, `dev/foo.lock`, `dev/branch.` and the like —
fails safe to the full suite instead of producing a filter
from a guessed base.
Known limit: a non-package config diff that turbo resolves to
zero packages also fails loud by design — that is the guard
working, and the cure is the full-suite resolution, not a
quieter guard. Wiring it into
`.github/workflows/ci.yml` is a one-line Khaled T3 edit; until
it lands, the interim rule stands: a merge-commit green is not
evidence of a test run.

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

## Remaining slices (S2–S5 criteria, incl. #134 fold)

- S2 proper (gated: driver ruling #165): integration rig in CI —
  `test:int` convention, Postgres service, erp/api auth paths
  (sign-in/OTP/session) against a real DB through the
  safe-database guard; contract tests for the auth store ports
  and the race suites distributed to the tier that proves them
  (#134 fold, re-verified against dev when S2 starts).
- S3: Playwright e2e signup-OTP journey on the capture sink
  (erp/web harness exists; journey spec is the slice).
- S4: `decideCiTier` gates the expensive integration/e2e jobs;
  advisory reporter from S2a becomes the gate, `verify` untiered.
- S5: captures workflow — EN/AR × light/dark, exact-head
  artifact, human-inspected, no pixel-diff; native captures use
  Maestro for capture/validation under D-0017 `accepted`
  (`docs/decisions/D-0017-maestro-mobile-capture.md`, owner `khni` on
  #420 comment 8253385924), superseding decision 4's Maestro rejection
  for that scope only.
- Books must-not-copy list stands in TAKE/FIX/ABANDON above;
  every later slice re-checks it before porting.

## Not proven by S2a

No integration rig, no e2e journey run, and the tier decision
gates no job yet. Proof for this slice: this package's unit
tests (rule + CLI adapter) and the advisory step's job summary
on the PR's exact head.

## Capture manifest check (#353)

`validateCaptureManifest` decides whether a proof's capture manifest lists every
cell of the matrix, once, at the head it claims. It is the API contract for
`scripts/check-capture-manifest.mjs`; both are slice #353, owner 009, package
contract owner 037.

- **Shape:** `{ head: string, entries: Array<{ file, sha256, bytes, head }> }`.
  `file` is a filename only, matching the matrix convention
  `<id>--<state>--<locale>--<theme>.png`.
- **Inputs:** the manifest, the required filenames, and the expected head. The
  caller supplies the required filenames from a trusted source; the CLI reads
  them from the pinned `scripts/fixtures/capture-manifest/matrix.json`, which a
  test in `@avuny/mobile-ui` holds to `captureMatrix`.
- **Failure vocabulary:** `missing-cell`, `unexpected-file`, `duplicate-file`,
  `wrong-head`, `wrong-manifest-head`, `empty-file`, `implausible-size`,
  `malformed-entry`, `empty-required-list`, `duplicate-required-cell`. The last
  two check the required list itself: an empty list proves nothing, and a
  repeated name would otherwise collapse in the set comparison while the count
  kept the array length, so a complete set could be reported over fewer distinct
  cells than it claims.
- **Which matrix:** the CLI covers exactly one matrix, the mobile-ui board
  matrix (`captureMatrix` in `packages/mobile-ui/src/board/capture-matrix.ts`),
  368 cells named `<id>--<state>--<locale>--<theme>.png`. That is not the
  four-case EN/AR x light/dark matrix documented above: `captureMatrix()` in
  this package yields four locale/theme entries for harness captures, and the
  board matrix is a different, larger list. Another capture matrix needs its own
  pinned list and its own CLI; passing one here fails as a wall of missing and
  unexpected cells, which is correct but reads as a validator bug if the two are
  confused.
- **Self-reported only:** this reads no files. It cannot establish that a
  capture exists, that its bytes hash to the declared sha256, that it was taken
  at the declared head, or that the image shows what its name says. Those stay
  human inspection and tooling elsewhere, and no result from this package may be
  cited as proof of them.
