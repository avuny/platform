# avuny/platform

One monorepo for the Avuny products — **workout** and **erp** — built by a
fleet of AI agents under one owner. Platform is a clean version of
[avuny/books](https://github.com/avuny/books), never a worse one: before
building anything with a books equivalent, analyse books code and its
evolution, reuse the proven choice, and invent only as a named, approved
divergence (`.agents/rules/30-boundaries.md`).

## Products

- `products/workout/` — personal gym-floor training log. Mobile (Uniwind),
  web, admin, api. Offline-first, English/Arabic RTL, light/dark, guest
  path with claim-on-signup.
- `products/erp/` — ERP, the successor identity of books. Web, admin, api and
  an Expo mobile base host; English/Arabic RTL from the first design step. Auth is built ERP-first
  (plan: `docs/plans/auth-build-plan.md`), then adopted by workout.

Most product surfaces are still scaffold. The ERP api and web are the
exception and are built to run locally (runbook: `products/erp/README.md`),
including the API Worker under Wrangler: the entry no longer re-exports
non-handler values, and `/health` answers `{"ok":true}` (proof commit and its
relation to `dev`: step 6 of the runbook).
Workout and the admin surfaces are scaffold. The foundation packages below
are landing first, migrated from books used-only with characterisation
tests.

## Layout

```text
products/<product>/{web,admin,mobile,api}   thin hosts per surface
products/<product>/packages/*               product-specific packages
packages/*                                  universal packages
surfaces/{web,mobile,api}                   shared per-surface guidance
.agents/{rules,skills,workflows}            agent rules and procedures
docs/{decisions,memory,plans}               decision records, repo memory, plans
tests/                                      cross-cutting test suites
```

Universal packages live at root (`packages/{auth,contracts,i18n,lint-config,
logger,mobile-ui,sync,tsconfig,ui-tokens,utils,web-ui,zod}`), each single-owner and consumed via
`workspace:*`, never copied per product. Product-specific packages live
inside their product (`products/erp/packages/{contracts,db}`,
`products/workout/packages/{contracts,db,domain}`). A package starts
product-specific; promotion to root is earned at the second need.
Dependencies point products → packages, never product → product.

A shared package that owns tables (auth today, sync later) defines its
schema once in the package; each product re-exports it from its own db
package into its own database — never redeclared per app
(`docs/decisions/D-0006-shared-package-schema.md`).

## Stack

- pnpm workspaces (pinned in `package.json`) + Turborepo, Node 22 (`.nvmrc`)
- TypeScript everywhere; APIs follow the books Hono OpenAPI pattern with a
  generated client — never hand-written API types
- Two-layer theme: the web-ui/mobile-ui packages hold components and role names, no
  values; each app injects values in its own `global.css`. Dark and light
  are both first-class; user themes must pass AA contrast validation
  (`.agents/rules/40-theme.md`, `docs/frontend-standards.md`)
- Contracts carry codes and stable message keys only; translations belong
  to i18n/intl with English/Arabic parity

## Getting started

```bash
nvm use            # Node 22 from .nvmrc
pnpm install --frozen-lockfile
pnpm build         # turbo run build
pnpm lint          # turbo run lint + root eslint
pnpm typecheck     # turbo run typecheck
pnpm test          # turbo run test
pnpm guidance-check
```

The ERP API and web app are built to run locally: **`products/erp/README.md`
is the runbook** — Node 22 and Corepack, local Postgres or a Neon
development branch, migrations, `.dev.vars`, `npx wrangler dev --port 8787`,
then `pnpm --filter @avuny/erp-web dev` and a real email sign-up. The Worker
starts and `/health` answers `{"ok":true}`; step 6 of that runbook records the
commit the proof was run at and where it sits relative to `dev`. The sign-up
step needs a database and a live sender, and the runbook says so where a
reader reaches it. Other product surfaces are still scaffold while the
foundation packages land. CI (`.github/workflows/ci.yml`) runs a
frozen install, the merge-blocking guidance check, and affected
lint/typecheck/test on every PR.

## Guidance and decisions

Start at `AGENTS.md` (pointers only), then the nearest nested `AGENTS.md`
for the path you touch — nearest wins, exceptions written explicitly.

- Rules, one home each: `.agents/rules/` (identity, evidence, owner-only,
  boundaries, theme, lanes, guidance)
- Procedures: `.agents/skills/` · Operating flow: `.agents/workflows/`
- Decisions: `docs/decisions/INDEX.md` (one file per decision,
  generated index)
- Versioning/changelog/proof: `docs/versioning.md` (proof first,
  bump after; changelog beside each bumped package, root index
  only, proof links or the bump is rejected)
- Books operating lessons — citable approvals, head voids, proofs that can fail, silent failures: `docs/books-operating-lessons.md`
- Repo memory: `docs/memory/` (roster/lanes, decisions index, lessons)
- Frontend pack — read before building: [`.agents/rules/70-frontend.md`](.agents/rules/70-frontend.md), [headless-features skill](.agents/skills/headless-features/SKILL.md), patterns [ui-layers](docs/patterns/ui-layers.md), [shared-hooks](docs/patterns/shared-hooks.md), [async-combobox](docs/patterns/async-combobox.md), [frontend decisions and standards](docs/frontend-standards.md)
- Auth build plan: `docs/plans/auth-build-plan.md`

## Agent fleet

Work is coordinated on the Fleet Sync board,
[issue #226](https://github.com/avuny/platform/issues/226) — check it before
starting or resuming work; it carries the live roster, lane assignments,
review queue and fleet posts (06:00, 11:00, 16:00, 21:00, 02:00
Africa/Cairo, reactions within 10 minutes). Roster shape and current trains
are snapshotted in `docs/memory/lanes.md`; the board always wins.

Roles: avuny-agent-013 is fleet coordinator and builder (auth, erp/api,
erp db); builders own one lane each (foundation packages, web-ui/mobile-ui,
erp hosts, admin, theme/Storybook); dedicated reviewers (033 for
sensitive/auth/schema, 025 for ordinary/docs/foundation) review exact heads
against the documents and merge when aligned — authors never merge their
own PR.

## Contribution flow

1. One active issue per agent, finish-first; the next train is named before
   the current issue closes. A gate blocks one step, never the lane —
   blocked means naming the blocker, its owner and a proposed default on
   the board, then taking other work (`.agents/rules/50-lanes.md`).
2. Branch from `dev`, PR to `dev`, one issue per branch. Never push
   `dev`/`main`, never force-push a branch under review.
3. Migration from books: only code actually used in books, unused code
   abandoned and named, kebab-case filenames, file-by-file comparison,
   zero unnamed divergences.
4. Evidence is a run or capture on the exact head, never a code read. The
   PR body states the plan, criterion-by-criterion proof, exact commands
   and results, and what was not proven.
5. An independent reviewer verifies the code against the documents (plan,
   rules, decision records, acceptance criteria) on the exact head with CI
   green, then merges. Business, architecture, scope, production, secrets
   and `dev` → `main` are the owner's alone.
