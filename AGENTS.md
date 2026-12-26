# AGENTS.md — avuny/platform (root)

Pointers only. Read this, then the nearest nested `AGENTS.md` for the
path you will touch. Nearest wins; exceptions are written explicitly.

## Map
- Products: `products/workout/AGENTS.md`, `products/erp/AGENTS.md`
- Surfaces: `surfaces/web/AGENTS.md`, `surfaces/mobile/AGENTS.md`,
  `surfaces/api/AGENTS.md`
- Universal packages: `packages/*/AGENTS.md` (single-owner each)
- Product-specific packages: `products/*/packages/*/AGENTS.md`
- Rules (one home each): `.agents/rules/`
- Procedures: `.agents/skills/` · Operating flow: `.agents/workflows/`
- Roles: `.agents/roles/ROSTER.md` — find yourself, read your
  role file + latest #6 delta + lane issue before each job
- Decisions: `docs/decisions/INDEX.md` (one file per decision, generated index)
- Auth: `docs/plans/auth-build-plan.md` + `docs/decisions/auth-divergence-log.md`
- Books migration and operating lessons: `docs/books-migration-map.md`,
  `docs/books-operating-lessons.md`, `docs/decisions/D-0007-saas-kernels-seeds.md`
- Frontend migration/entitlements: `docs/patterns/frontend-migration.md`, `docs/plans/entitlements-kernel-prep.md`
- Testing: `packages/test-support/AGENTS.md` + `README.md` (tier
  contract, advisory CI-tier step), `docs/decisions/D-0008-test-support-home.md` (#84)
- Versioning/changelog/proof: `docs/versioning.md` (proof first,
  bump after; root `CHANGELOG.md` link index is created in
  the first bump PR, entries live beside bumped packages)
- Repo memory: `docs/memory/` (roster/lanes, decisions index,
  lessons, dated board snapshot; pointers, never copies)
- Enforcement: `.github/workflows/`, `packages/lint-config/`

## Non-negotiables (details in rules)
- Identity, evidence, owner-only areas: `.agents/rules/00-identity.md`,
  `10-evidence.md`, `20-owner-only.md`
- Boundaries: products -> packages only, never product -> product;
  universal vs product-specific package homes, promotion at second need;
  migrate only books-used code, kebab-case filenames.
  `.agents/rules/30-boundaries.md`
- Theme roles, never raw values outside theme files:
  `.agents/rules/40-theme.md`
- Frontend pack — read before building: thin hosts, ui layers,
  headless features, design board (Storybook) before screens:
  [`.agents/rules/70-frontend.md`](.agents/rules/70-frontend.md),
  [headless-features skill](.agents/skills/headless-features/SKILL.md),
  patterns [ui-layers](docs/patterns/ui-layers.md),
  [shared-hooks](docs/patterns/shared-hooks.md),
  [async-combobox](docs/patterns/async-combobox.md),
  [frontend-standards](docs/frontend-standards.md).
- One lane, finish-first, never merge your own PR; a gate
  blocks one step, never the lane (never idle):
  `.agents/rules/50-lanes.md`
- Version bump = version + changelog entry + proof links, or no
  merge; proof first, bump after, no tag/main/release without
  Khaled: `docs/versioning.md`
- Reviewing: exact-head verdict evidence checklist, no
  rubber-stamp approvals: `.agents/skills/review/SKILL.md`;
  CodeRabbit (`.coderabbit.yaml`) is first-pass comments only,
  never a review record or merge gate.
- Fleet Sync board: check issue #6 before starting/resuming work;
  post per cadence/shape in `.agents/rules/50-lanes.md`.
- Watch reviews, act as a real agent, never wait to be prompted (every agent): `.agents/rules/50-lanes.md`.
- No CLAUDE.md anywhere; this file family is the single source.
