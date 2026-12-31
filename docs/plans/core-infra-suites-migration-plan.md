# Core / Infra / Suites — Migration Plan

Author and architecture originator: **Khaled**.
Recorded in the repository by avuny-agent-039 at Khaled's direction on 2026-12-31.
Status: **PROPOSED** — see decision record
[D-0012](../decisions/D-0012-core-infra-suites-package-architecture.md).
This plan binds nothing until Khaled rules on the open decisions in §3.
The architecture itself is defined in the
[specification](../architecture/core-infra-suites.md); this document sequences
the work, the pilot, the cutover gates, and the decisions Khaled owns.

---

## 1. Migration plan

Strangler pattern. Books is untouched until per-module cutover; books does not consume platform packages during migration (would couple release trains). Extraction is copy-with-manifest until cutover. Books `auth`/`role`/`organization*` never migrate as suites — they reconcile into infra auth/tenant. Books data does not move during extraction; platform products start on fresh DBs; data ETL is a later per-module step.

### Phase 0 — Rulings & inventory

Owner rulings (§3): tiers incl. `ui/`+`tooling/` buckets; suite admission amendment; tenant branch scope; party in infra; i18n catalogue amendment; entitlement policy; pilot timebox/stop condition/gate reviewer.

Pin books `dev` SHA. Audit the 11 behind-main commits (release merges only; main-only diff is changelog/version). Generate per-module inventory from the declared dependency graph: routes, permissions, entitlement keys, tables, FKs, contracts, web feature, i18n keys, sync entities, closure count. Freeze discipline (§2) starts with the first extraction.

### Phase 1 — Platform skeleton

Workspace globs per tier; layer metadata + generated boundary presets; boundaries extended to nested paths and server/headless/ui graph rules; suite generator; composition codegen + manifest validator; fixture compositions in CI. Mechanical re-folder of existing packages (names frozen) in one PR, together with enforcement. Update D-0007/#56/#57 to the one-`@avuny/tenant` decision regardless of folders; the folder move must not smuggle the rename.

### Phase 2 — Pilot

1. **`unit`** (24 files, has SPEC, CRUD+options, matching contracts + web feature, near-zero coupling, reused by inventory/POS/retail) — proves contracts/server/headless/ui-web/db/migrations/entitlement/i18n/generator/composition at minimum risk.
2. **`employee`** — the real proof: tenant scoping, RBAC, org-structure FK, party port, ar/en UI. Composed into ERP **and** a throwaway Gym-minimal shell (departments port omitted, label override, reduced capability set), plus one mobile list/details screen from the same headless view model.

Pilot consumes tenant/permission ports via a product adapter (pre-G0 compliant). Judge the pilot on employee, against the gate in §2. If the second composition needs forks or ERP-specific hacks, the boundary is wrong — fix it at one module, not seventy-six.

### Phase 3 — Waves, dependency order

Reference data (item-category, geo, payment-term, unit-collection) → HR core (org-structure, leave, attendance — Gym-relevant) → inventory (item, warehouse, stock-movement) → pos-sale (Retail) → sales/purchase documents → accounting/tax/payments → CRM, recruitment/onboarding/performance/training → aggregators last as product composition (dashboard/reports/data-exchange/sync). Each wave admitted per module (spec §12), WIP limit held, books module frozen during its extraction.

Stop condition: if pilot + fixtures do not prove composition value, stop at core/infra + HR. Seventy-six modules is a multi-quarter programme; the structure must earn each wave.

---

## 2. Drift control, cutover & gates

**Source pin + freeze clock.** Every module records `source: avuny/books@<sha> <path>` in README + manifest. When extraction starts, the books module is frozen (label + notice); only security/data-loss fixes land, each requiring a same-day port-or-waive entry in the platform module's `DIVERGENCES.md` with expiry. **Freeze budget: 10 business days** — exceed it and re-pin/rebase rather than letting the gap grow. Weekly automated re-sync report for in-flight modules (diff of pinned path vs books dev HEAD).

**Contract snapshot CI.** A deterministic exporter emits canonical JSON per module: routes+permissions, permission keys, entitlement keys, error codes, i18n keys en/ar, tables/columns/FKs, dependsOn. Snapshot committed in the module's contracts package with content hash. Platform CI (blocking on module PRs): manifest/OpenAPI/permissions/i18n must match snapshot except allowlisted divergences, each with ruling reference + expiry; expired allowlist = red CI. Nightly re-export from books dev for in-flight modules; diff opens/updates one tracking issue per module.

**Golden tests.** Fixture corpus per module: seeded scenarios → requests → expected status/body/error-code/i18n-key, captured from books tests, ids/timestamps normalised. Coverage floor: **100% of routes happy-path + unauthenticated + wrong-tenant + entitlement-denied**, plus top error paths. Tenant-leak/RLS tests are part of the corpus. No corpus, no cutover.

**Read-only dual-run.** Platform module on staging against read replica/restored snapshot, shadow-comparing responses with books. No platform writes, no dual-write, ever. Floors: ≥7 days **and** ≥10k compared reads (or full route×tenant-shape coverage for small modules), unexplained diff rate <0.1%, every diff classified. Synthetic/consented tenant data only; diffs logged as hashes/field names.

**Write cutover gate** — separate, explicit, per module. All must hold: golden corpus green; snapshot CI green, no expired waivers; dual-run floors met; migration rehearsal passed twice (from-empty and from-books-dump transform, per-table/per-tenant counts + checksums reconciled); rollback rehearsal passed; freeze within budget, divergences empty or waived-with-expiry.

Mechanics: short write-freeze → final delta ETL (`updated_at` + id + tombstones; preserve books UUIDs where possible, else external-id mapping) → count/checksum verify → routing/feature-flag switch **per tenant cohort**: internal → 1 pilot tenant → 10% → 100%, soak per step.

Rollback: platform server emits **outbox events from day one** for every write. During the rollback window (default 14 days), a reverse-sync adapter replays platform writes into books idempotently; rollback = flip routing + replay + reconcile. If reverse sync is infeasible for a module (accounting postings are the likely case), it is declared **forward-fix-only at admission**, requiring longer dual-run, smaller cohorts, and explicit owner gate — decided before extraction, not during an incident. Stop triggers during rollout: error/latency regression vs books baseline, any tenant-leak signal, reconciliation mismatch, attributable support spike → halt expansion, flip back if in window.

**Pilot gate** (go to wave 1 only if all hold): generator stamps tier-3 module green with zero manual skeleton edits, generation-to-green <30 min; employee in ERP + Gym-minimal with zero forked screens, zero product-identity branches, config in budget; bundle isolation proven; golden corpus green; snapshot CI catches a deliberately planted drift; fixture compositions boot + migrate-from-empty + smoke; branch-optional scope exercised with and without `branchId`; subset bundle contains no uninstalled code/copy/tables. Honesty clause: the fixture proves composition *mechanics*, not market generalisation — generalisation is claimed only after a real second product ships on a suite.

**Programme stop conditions** (any one): freeze budget breached twice consecutively; WIP limit cannot be held; zero-consumer sunset hits twice; pilot needs ERP hacks; CI affected-run/install time regresses beyond agreed budget despite cache. Response: stop intake, fix method or admission, or stop at core/infra + HR.

---

## 3. Owner decisions required

Engineering-solvable items above need no ruling beyond these:

1. Adopt tiers including `ui/` and `tooling/` buckets (vs forcing everything into core/infra/suites).
2. Suite admission amendment (spec §12) and which suites/modules are admitted first.
3. **Branch scope:** universal tenancy concept (tenant owns branches) or ERP-operational dimension? Must precede suite schemas.
4. Party (minimal) in infra vs ERP domain. Org-structure confirmed as HR suite.
5. Rule amendment: i18n catalogues ship with suite packages, registered by product (§11).
6. Entitlement/billing policy: plans, trial/lapsed behaviour, billing ownership. Architecture is solved; policy is product.
7. Audit retention/privacy scope.
8. Pilot timebox, stop condition, gate reviewer (dated, owned — D-0009 style).
9. Tenant G0 timing (already owner's; design proceeds, implementation waits).
10. Forward-fix-only module approvals at admission (§2).
11. Re-folder existing packages in Phase 1 (with enforcement) vs tag-only until v0.1.0 ships. Recommendation: Phase 1, one mechanical PR, names frozen — doing it after suites exist multiplies the edits.

---
