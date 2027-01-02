# Frontend standards — decisions record and books-first standard

Status: standing standard for every platform frontend (erp web/admin,
workout web/admin/mobile). Owner: Khaled. First consumer: erp/web
scaffold, issue #31 (avuny-agent-032). Compiled 2026-12-22 from
Khaled's decisions with avuny-agent-013 (2026-12-20 → 12-22) and a
measured audit of books `apps/web` (~190k LOC hand-written, 147 route
files, 242 vitest files, 94 Playwright specs). Platform is a clean
version of books, never a worse one: where books proves a pattern,
keep it; where books has a named gap, fix it here, not by invention.

## 1. Decisions Khaled made with 013 (recall record)

| # | Decision | When / context | Why | Recorded |
|---|---|---|---|---|
| 1 | Design system board before screens: one board, every component/state, exact labelled values (buttons, spacing, gaps, font sizes) | 2026-12-21 playbook; screens-first judged backwards | Agents reproduce values, not screenshots | Playbook step 4; not yet in repo rules — this doc |
| 2 | Tokens as code; raw hex and raw `fontSize` outside theme files fail lint, raw `px` is review-enforced only | Playbook Q&A round 1–2 | Screenshot targets, specs are measurements | `.agents/rules/40-theme.md`, lint-config |
| 3 | Adult professional shipped-product look: flat slate, dense real data, blue primary, green only for completed states, radii 6–10px, hairline borders, uppercase micro-labels, full app chrome; no gradients/glow/cute concept/oversized radii/excess whitespace | 2026-12-21 00:32, workout v1 rejected vs his 3 reference screenshots | v1 read basic/childish | Workout design package; gap in repo — this doc |
| 4 | Dark AND light both first-class, equally polished; light never an inversion/afterthought; AA contrast both, script-computed | 2026-12-21 00:34 | He checked it was explicit in the prompt | `40-theme.md` (partial); this doc |
| 5 | Modern clean UI, functional animation only; motion never delays the core action; respect reduced-motion | 2026-12-20/21 workout spec + v2 | Gym-floor speed | Gap — this doc |
| 6 | Two-layer theme: `packages/web-ui` + `packages/mobile-ui` own role names + components, no values; each app `global.css` owns values; `ui-tokens` is the role contract/parity; runtime switching via CSS variables; user themes AA-validated before offered | 2026-12-21 Q&A C13, scaffold | One component set, per-app brand, no rebuild | `40-theme.md`, D-0001 area |
| 7 | Workout mobile on Uniwind (Tailwind + runtime theme), not StyleSheet | 2026-12-21 five proposals approved | Runtime theme switching | Scaffold/decisions memory; verify in repo |
| 8 | erp web + admin EN/AR RTL from first design step; Arabic letter-spacing never (breaks joins); tabular numbers for money/tables | 2026-12-21 proposals; books practice | RTL is structural, not a translation pass | `surfaces/web/AGENTS.md` |
| 9 | Contracts carry codes + stable message keys only; translations owned by the owning package/suite (server `./intl`, headless `locales/{en,ar}`; product registers installed modules only, product-owned copy in product intl), en/ar parity enforced; no `*_ar`/`*_en` columns | 2026-12-22 07:45 correction; i18n standard 2026-12-20 | Contracts purity; scalable locales | `30-boundaries.md`, D-0004 (PR #26) |
| 10 | Frontend imports `@avuny/auth/contracts` subpath; purity lint-enforced (zod/types only, no server imports); separate auth-contracts package only on real second need | 2026-12-22 07:42–07:44 | No server code in browser bundle, no premature package | D-0004 (PR #26) |
| 11 | Hono OpenAPI like books server; frontend consumes generated client/contracts, never hand-written API types | 2026-12-22 07:57 | Books proved it; drift otherwise | D-0005 (PR #26); this doc §3 |
| 12 | Shared-schema pattern: shared package defines tables once, product db package re-exports into its own database | 2026-12-22 08:49 endorsed | No duplicate schemas | D-0006 (PR #29) |
| 13 | Books-first, clean not worse: analyse books code + evolution before building; invent only as named approved divergence | 2026-12-22 07:51–07:53 | Books paid for lessons (e.g. #1641 hashing) | D-0005, `30-boundaries.md` |
| 14 | Migration: only books-used code migrates, unused abandoned named; universal kebab-case filenames | 2026-12-22 02:34 | No dead code, one style | PR #25, `30-boundaries.md` |
| 15 | Proof: screenshots from exact head, Arabic captures inspected; playbook screenshot-diff ≤0.5% in CI | Playbook step 5/7; fleet rule | Evidence is a run/capture, not a code read | Corrected by books evidence §6 |
| 16 | UI email-only for identifiers now; infrastructure accepts email+phone+username | 2026-12-22 02:30 D-AUTH-06 | Product choice, not a platform limit | Divergence log, plan |
| 17 | Lane = vertical feature end-to-end, not layer split; all agents one version + prep lanes; proof pack before version bump | Playbook Q&A | Ownership and closure | Playbook; `50-lanes.md` partial |

## 2. What books proves — keep clean (do not reinvent)

- **Stack:** React 19 + Vite + TanStack Router (file routes, generated
  tree checked in, `autoCodeSplitting`, routes thin — median 24 lines)
  + TanStack Query + TanStack Table via ui-package data-table kit +
  react-hook-form + zodResolver + Tailwind v4 + shadcn-style
  `@workspace/ui` (66 components + 77 blocks) + lucide + sonner.
- **Data seam:** OpenAPI → orval react-query hooks → feature
  `<name>-api.ts` wrapper (normalises shape, owns invalidation) →
  containers → pure views. Only `*-api.ts` may import the generated
  client. Generated query keys, prefix invalidation, per-module
  `useInvalidate*`. Defaults: `staleTime 30s, retry 1,
  refetchOnWindowFocus false`; named tiers for overrides.
- **No global store.** Server state = React Query; cross-cutting
  client state = 4 providers (theme, language/dir, selected org,
  router adapter). No zustand/redux. Resist adding one.
- **Mutations pessimistic** (no optimistic updates) for ERP money/
  stock truth; `mutateAsync` + invalidate + server field errors mapped
  onto form fields. Selective optimism only for low-risk toggles,
  via a shared helper, named per use.
- **Cursor-options combobox** (debounced 300ms, fetch-on-open, keyset
  cursor, dedupe) is the best data pattern in books — reuse it, and
  promote debounced search to list screens.
- **Feature anatomy:** `<name>-module/{types,*-api,forms,list,details,
  components,lib}`, barrels, features never navigate (routes decide,
  callbacks in), permission gating cosmetic only (server enforces).
- **Table contract:** server pagination (`manual` + `rowCount`),
  error ≠ empty ≠ stale-refetch states, skeleton rows, `aria-busy`,
  mobile cards. Inline errors first; toast only for session/auth/
  exceptional events (books: 5 toast calls total).
- **i18n:** typed keys, ICU plurals (Arabic 0/1/2/5/11 tested),
  en/ar leaf-key parity test, detector persisted, `dir=ltr` isolation
  for money/numbers, logical CSS utilities.
- **Theme:** one token file, semantic roles, both palettes designed
  (not inverted), system default + persistence + cross-tab sync,
  reduced-motion block, contrast ratios measured in comments.
- **Auth web:** same-origin `/api` via web Worker service binding so
  refresh cookie stays first-party (#1591 — cross-origin made idle
  tabs sign out); single-flight refresh queue, retry-once,
  code-gated refresh, pre-write session check that cancels instead of
  sending into a dead session, 401-vs-other-failure distinction.
- **Testing:** pure-logic/normalizer vitest colocalised (242 files);
  Playwright real stack, own user per test, duration-sharded with a
  completeness-checked shard plan; captures declared once, en/ar ×
  light/dark × desktop/mobile, completeness-gated, human-inspected.

## 3. Named improvements over books (fix, don't copy the gap)

1. **List state in URL:** books keeps page/search/filter in local
   state (55 pagination blocks) — no shareable links, back loses
   state. Platform: zod `validateSearch` (`page,pageSize,search,
   status…`) in the list template from the first screen.
2. **Route loaders/guards:** books guards are components, 0 loaders —
   session→permissions→list waterfall. Platform: `beforeLoad`/loader
   with `ensureQueryData` at layout routes, return-to URL, component
   guard only as render fallback.
3. **Generated client discipline:** no hand-written files under the
   generated client dir (books has 5 impersonating orval output);
   regenerate in CI, fail on diff; split output by tag; pin codegen
   version; lint-enforce the `*-api.ts` import boundary (books: 35
   leaks, rule enforced by review only).
4. **Sorting honesty:** books disables sorting everywhere while the
   kit implies it. Decide per list contract: server `sortBy/sortDir`
   wired, or no sortable affordance. No dead kit surface.
5. **Form schemas derived from contracts** (`.extend`/factory with
   injected translated messages) so bounds cannot drift; books
   hand-duplicates bounds mitigated only by shared constants.
6. **Error boundaries:** books has none. Root + route boundaries,
   localised fallback + retry, translated 404. Code→messageKey
   mapping is the default; server message is detail, not copy.
7. **Auth hardening:** access token memory-only, not `localStorage`
   (XSS); `X-Requested-With`/CSRF on all mutations, not only
   refresh; platform header (`x-client-platform`) as erp/api expects;
   no full-page reload on sign-in/out. Mobile: body tokens, secure
   storage — never the web cookie shape.
8. **i18n completeness:** lazy-load namespaces or drop the unused
   http-backend (books bundles 62 namespaces up front); wire
   `sync:i18n:check` into CI (books drift exists today); one locale
   policy — `ar-EG` tag + explicit numbering system decision
   (Latin vs Arabic-Indic digits per surface, stated once) + one
   shared date/number/currency formatter (books: 18 money-format
   copies, inconsistent digits); bundle a real Arabic font (books
   names Noto Sans Arabic but never loads it); pre-paint `lang/dir`
   and theme script in `index.html` (books flashes LTR/light);
   lint-ban physical spacing/alignment in app code.
9. **Accessibility as fixture:** axe in the shared Playwright fixture
   for every journey (books: 20/94 specs), exclusions carry issue +
   expiry, keyboard journey tests (tab order, dialog focus
   trap/return), skip-to-content link, translated toggle labels.
   Target WCAG 2.2 AA.
10. **Bundle/perf budgets:** books measures nothing (65k-line client,
    `export *` barrels, no budget). Platform: bundle-analyze +
    size-budget ratchet in CI from scaffold, router
    `defaultPreload:"intent"`, dynamic-import heavy libs (excel,
    highlighters) as books does, CSP + `index.html` cache policy
    (books has neither), immutable hashed assets (books: keep).
11. **Lint as gate:** books web lint is report-only with a 132-warning
    budget. Platform starts at zero: boundary, a11y, RTL-logical,
    raw-value and contracts-purity rules machine-checked day one.
12. **Offline stated, not assumed:** erp web is online-first (books
    web has no service worker/PWA — deliberate but undocumented);
    workout mobile is offline-first per spec (SQLite, outbox, sync
    designed early/built late). Each surface states its stance in
    its AGENTS.md; web adds online-status + form-preservation on
    failure, not a fake offline mode.

## 4. Component and folder boundaries

- `packages/web-ui` (`@avuny/web-ui`): books `packages/ui`
  migrated used-only, refactored/enhanced to the new rules —
  primitives + blocks (data-table, form, layout), router-agnostic
  via adapter, role names only, no product imports, no fetching.
  `packages/mobile-ui` (`@avuny/mobile-ui`): same component
  names/props/layers pattern on Uniwind + React Native Reusables
  (shadcn-style; CLI copies source in, owned and refactored here,
  Uniwind variant only). Khaled directed these homes 2026-12-22
  11:21 EET; the `packages/ui` stub is renamed/split into them in
  issue #35 — no third ui package. `packages/ui-tokens`: role
  contract + parity check. 032 erp hosts consume web-ui/mobile-ui.
- Product web: `features/<name>-module/` anatomy as books; shared
  pickers/badges used by many modules live in `features/lib` or ui
  blocks, never inside a sibling module (books coupling lesson).
- Split any `*-api.ts` over ~800 lines by sub-resource
  (queries/mutations/options); HR-era books modules broke size
  discipline — platform does not repeat it.
- Loading/empty/error/stale are designed states for every screen,
  in the design board, en/ar × dark/light — not afterthoughts.

## 5. Design-board gate (per product/surface, before screens)

Board shows every component/state with labelled values, dark+light,
EN+AR RTL, dense real data, full chrome. Khaled approves the board
(the design bar is one of his three gates: product bet, design bar,
release proof). Tokens land as code from the board; screens are
screen-spec + screenshot pairs against it.

## 6. Proof correction — screenshot diff

Playbook proposed ≤0.5% pixel diff. Books evidence (#1319): seeded
orgs/users/timestamps differ per run, so pixel diff reported noise on
unchanged screens and was removed; gate is completeness-checked,
human-inspected exact-head captures with reviewer-named images.
Platform follows books until pinned-seed rendering exists; then diff
may return with a "not comparable" state. Do not promise diff proof
the seed cannot support.

## 7. Open items for Khaled (not decided, do not invent)

- Digit policy per surface (Latin vs Arabic-Indic) and Arabic font
  choice; workout v2 design verdict still pending — erp visual
  identity (brand vars) not yet set.
- erp admin: separate app vs role-gated area of erp web.
- PWA/installable erp web: books says no; confirm or except.
