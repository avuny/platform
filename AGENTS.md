# AGENTS.md — avuny/platform (root)

Pointers only. Read this, then the nearest nested `AGENTS.md` for the
path you will touch. Nearest wins; exceptions are written explicitly.

## Map
- Products: `products/workout/AGENTS.md`, `products/erp/AGENTS.md`
- Surfaces: `surfaces/web/AGENTS.md`, `surfaces/mobile/AGENTS.md`, `surfaces/api/AGENTS.md`
- Universal packages: `packages/*/AGENTS.md` (single-owner each)
- Product-specific packages: `products/*/packages/*/AGENTS.md`
- Rules (one home each): `.agents/rules/`
- Procedures: `.agents/skills/` · Operating flow: `.agents/workflows/`
- Roles: `.agents/roles/ROSTER.md` — find yourself, read your role file + lane
  issue before each job; interim until structured state is enabled (55-state.md): latest #226 delta
- Decisions: `docs/decisions/INDEX.md` (one file per decision, generated index)
- Auth: `docs/plans/auth-build-plan.md` + `docs/decisions/auth-divergence-log.md`
- API routes: `.agents/skills/api-hono-routes/SKILL.md` (route checklist + target shape; any `*.route.ts` PR names it)
- Books migration/lessons: `docs/books-migration-map.md`, `docs/books-operating-lessons.md`, `docs/decisions/D-0007-saas-kernels-seeds.md`
- Research (24-25 Dec, checked on delivery): `docs/platform-map.md`, `docs/platform-analysis.md`, `docs/books-analysis.md`, `docs/plans/kernels-plan.md`
- Frontend migration/entitlements: `docs/patterns/frontend-migration.md`, `docs/plans/entitlements-kernel-prep.md`
- Testing: `packages/test-support/AGENTS.md` + `README.md` (tier contract, advisory CI-tier step), `docs/decisions/D-0008-test-support-home.md` (#84)
- Versioning/changelog/proof: `docs/versioning.md` (proof first, bump after; root `CHANGELOG.md` link index created in first bump PR, entries live beside bumped packages)
- Repo memory: `docs/memory/` (roster/lanes, decisions index, lessons, dated board snapshot; pointers, never copies)
- Enforcement: `.github/workflows/`, `packages/lint-config/`
- Technical writing: `docs/standards/technical-writing.md` — binding for docs, issues, PRs, reviews, specs, agent reports; complete the readability/agent-compatibility checklist before submitting.
- Technical writing application notes: `docs/standards/technical-writing-application-notes.md` — how the fleet applies the standard above; the standard is the single home.

## Non-negotiables (details in rules)
- Identity, evidence, owner-only areas: `.agents/rules/00-identity.md`,
  `10-evidence.md`, `20-owner-only.md`; owner seat (approved,
  decision 16; effective on landing): `.agents/roles/owner.md`
- Owner authority (`khni`): `.agents/rules/20-owner-only.md`
- Outcome, coordinator charter, security, state (approved
  decision 16, 2026-12-27; effective on landing): `05-outcome.md`, `15-coordinator.md`,
  `25-security.md`, `55-state.md` in `.agents/rules/`
- Boundaries: products -> packages only, never product -> product;
  universal vs product-specific package homes, promotion at second need;
  migrate only books-used code, kebab-case filenames.
  `.agents/rules/30-boundaries.md`; seed vs admin config:
  `.agents/rules/35-configuration.md`, D-0010
- Theme roles, never raw values outside theme files: `.agents/rules/40-theme.md`
- Frontend pack — read before building: thin hosts, ui layers,
  headless features, design board (Storybook) before screens:
  [`.agents/rules/70-frontend.md`](.agents/rules/70-frontend.md),
  [headless-features skill](.agents/skills/headless-features/SKILL.md),
  patterns [ui-layers](docs/patterns/ui-layers.md),
  [shared-hooks](docs/patterns/shared-hooks.md),
  [async-combobox](docs/patterns/async-combobox.md),
  [frontend-standards](docs/frontend-standards.md), [docs/GIT.md](docs/GIT.md).
- Seats, parking, WIP limits, pull assignment, locks:
  `.agents/rules/50-lanes.md`
- Version bump = version + changelog entry + proof links, or no
  merge; proof first, bump after, no tag/main/release without
  Khaled: `docs/versioning.md`
- Review: `.agents/skills/review/SKILL.md` — sole binding home.
- Fleet Sync #226 (#6 frozen) governs interim until
  structured state exists (`55-state.md`); decision 16,
  Khaled own voice 2026-12-27 21:23 EET.
- No CLAUDE.md anywhere; this file family is the single source.
