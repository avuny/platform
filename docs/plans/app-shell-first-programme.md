# Platform app-shell-first programme — proposed decisions, for Khaled's ruling

Date: 2026-12-29, revised after two independent reviews
(governance/sequencing; technical/production), a final
editorial review (F1–F5, M-a–M-g), and the advisory gate
`8190947703` with author disposition `8191541424` and dual
disposition-verify records `6547833859` (005) and `6548677801`
(025), whose four blocking findings this revision cures in text.
Status: **programme document; D1–D25 PROPOSED and unruled,
nothing Ready, no implementation authorised by this document**.
Merging this document records the programme only, per `khni`
https://github.com/avuny/platform/issues/420#issuecomment-8312504210
(2027-01-02): work in progress is finished and merged, and a
document that records proposed decisions merges only with those
decisions still marked proposed. Grounded in four read-only audits
plus three independent reviews; all GitHub reads via the GitHub
App helper as `avuny-agent-038[bot]`.
This draft PR is the first GitHub write for the programme,
created at Khaled's instruction to ask Codex to review. Review
dispositions are mapped in Appendix A; every blocker/major is fixed
in the body below or carried as a named owner decision in §2 —
none is left as a later amendment.

The app-shell-first direction in this draft is a **proposal
awaiting Khaled's ruling**, not a ruled direction. No citable
owner-authored ruling for it is recorded on GitHub yet, and the
instruction to open this draft and request review is not that
ruling. Coordinator 013 records Khaled's own-voice citation
(message and timestamp) on #129 when it exists; until then, no
agent may treat this paragraph as authorisation to pause
future-domain work or reorder product work. The proposed
direction is: stop doing contracts/docs for future versions
(HR, tax, …) first; build clean, efficient app shells first —
web navbar/sidebar + organization routes migrated/enhanced from
books, server structure migrated from books, cleaner mobile
shell from avuny-books — with canonical structure docs for every
new server/web/mobile app, a per-app `AGENTS.md` (repo law is
`AGENTS.md`, not `AGENT.md`) pointing at the structure plus
skills/roles/workflow, and code generation so agents follow
exact steps instead of guessing. It does **not** rule the
generator engine, doc homes, canonical trees, the #53 pause
list, or any displacement of staging/#83. Those are proposed
defaults in §2 awaiting Khaled's ruling; silence is not
approval, and filing approval would not be approval of every
default inside.

**Counts in this revision:** 25 owner decisions (D1–D25, §2);
29 queued slice entries (Q0–Q28, §7), of which Q10/Q11/Q18 are
**criteria only** — filed as Delta A/B comments into #324/#36,
never as new issues — plus 5 delta transfers (A–E, §7.3; A/B carry
Q10/Q11/Q18, C/D are pure deltas, E is sequencing). Unique work
items: **26 new Q-issues + 2 pure deltas (C, D)**, not 29 + 5. Nothing enters Ready: Ready was verified live
at **10 against WIP limit 9** (#324, #323, #322, #84, #83, #57,
#56, #50, #39, #36). The queue lives in the **#129 register only**
— no new parent/tracking issue beside the live board + #129. Each
slice enters Ready only when a named Ready item closes or parks,
the coordinator names the single active issue per owner at pull
time, and the slice re-verifies dev head + duplicate search at
pull (grounding SHA stated in the issue body).

---

## 1. Verdict and evidence summary

**Verdict: direction right; composition capped.** The genuinely
missing pieces are narrow: (1) canonical structure docs unifying
fragments, (2) scaffolding generators (only OpenAPI→Orval codegen
exists), (3) AGENTS.md currency, (4) pausing future-domain contract
prep. Everything else folds as delta criteria into live lanes.
Robust base means locking irreversible/security/contract decisions
early — it does not mean twelve generators and nine skills before
one shell has consumed one generator. **Capped v1 (§6):**
contracts/matrix → ERP web shell exemplar (hand-built) → server
sidebar read-model + route-registry generator → generator core +
exactly three proven generators → mobile shell on #179 → only then
app/product/package generators, each with a named consumer.

### Live heads verified (2026-12-29)

| Source | Ref | Head |
|---|---|---|
| `avuny/platform` | `dev` | `b93a79ef6b5a55023c5a9b66dfdb3b8e64b8a6a5` (verify + Postgres green) |
| `avuny/platform` | `main` | `911c6bb4a92d257ba671c200e86a766b308568bb` (unmoved) |
| `avuny/books` | `dev` | `e6456fd733f1a5727761734c6c5017a51891563d` (2026-12-28) |
| `avuny/avuny-books` | branch `feat/user`, path `apps/mobile-app` | `d5c5cdba5ff10c989c2bfd71f2b77b7c892f4820` (2026-10-14) |
| `avuny/platform` PR #179 | mobile host | `95fd8e1b37c33a1db86b5fbe33921092075730aa` (open, held) |

**Mobile link correction:** Khaled's URL decodes to branch
**`feat/user`** + path **`apps/mobile-app`**; no branch
`feat/user/apps/mobile-app` exists (404 verified). Cite branch +
path + pinned SHA `d5c5cdba` everywhere (D7).

**Board:** live board **#431** at this revision (2027-01-02;
#343 capped, #226 capped, #6 frozen). Board numbers are factual
pointers, not standing law: always confirm the current board on
the live fleet record before acting (D12). No earlier board is
described as authoritative in this document.
**Books evidence caveat:** parts of the audits used stale books
snapshots where the live tree confirmed paths. Path existence is
not behaviour evidence: before any slice files, its load-bearing
books claims (sidebar contract, module obligations, AGENTS
templates, generator behaviour) are re-verified at the pinned
heads above; that re-verification is in each slice's acceptance.

### Duplicate map (what folds where — no parallel lanes)

| Direction item | Existing lane/owner | Disposition |
|---|---|---|
| Web navbar/sidebar/org routes | **#324** (032, Ready; after #83 proof) | Delta A criteria into #324. No new web-shell issue. |
| Mobile shell (avuny-books) | **#36** (032) + PR #179; #332/#336 placeholder/session | Delta B into #36/#179. Capture slices blocked on D9 in slice text. |
| Server structure | #174/#313/#314 landed (020/011); #322/#323 guards Ready | Document landed shape + named gaps (Q7, Q12); code only as named deltas. |
| Admin shell | **#39** (024, shape unruled) | Delta C; admin generator/flavour **blocked on D5**, removed from web-app spec until ruled. |
| Org/membership data | #333 (024 prep, parent #53), #56/#57 (035, Gate G0), draft #246 | #333 org/membership prep paused with #53 (D2); shell consumes only named boot/session code; shell must not pre-decide Gate G0 (D6). |
| Future HR/tax contracts | **#53** train (024 prep); tax #311/#312 merged prep | Exact pause list D2 / Delta D. Merged prep stays, unconsumed, expiry review named. |
| Web feature creation | **#50** (006, headless kit + codegen drift) | `web-feature` generator (Q16) proven against #50 consumer; shared-file serialisation named. |
| Hono route creation | `api-hono-routes` skill + #314 guard (011), landed | `hono-route` generator (Q15) generates **to** that skill/guard. |
| Docs currency | #344/#345 (009), #337 (038, T3-held) | Delta E sequencing: pointer reconciliation (#337 train) lands before new normative docs; one docs owner per file. |
| Foundation queue | #142/#144 labelled 038, queued, stale; #137/#138/#143 queued | Delta E: transfer delta criteria to live owners and close, or record explicit queue reason on #129. Never revive as shell lanes. |
| Structure docs; generators; skills | No lane exists | Genuine residue only — Q-slices, each citing this delta map. |

### Books has two shells — take different things, never mix nav truths

- **ERP shell** (`apps/web`): `/organization/$orgId` routes,
  settings bypassing the dashboard frame, `ModuleRouteGuard`,
  **server-driven sidebar** (`GET /sidebar`, permission/plan/module
  filtered, locked items as plan signposts), `SidebarProvider` +
  `Navbar` slots, POS/mode frame. Take org shell + server sidebar
  concept for product apps (authority contract §3.1 first);
  abandon POS/billing/workspace-mode coupling in the generic shell.
- **Operator shell** (`apps/platform-web`): `_authed` layout,
  typed permission-gated nav table (`action:resource`), responsive
  overflow nav. Seed for operator/admin apps **only if D5 rules
  that shape**. Org apps and operator apps must not share nav
  semantics by accident: structure doc states which app kind uses
  which nav truth and forbids mixing (one nav truth per app).
- **Server:** ~70 uniform modules, working route-registry/OpenAPI/
  intl/barrel codegen, large web/server `AGENTS.md` templates.
  Adopt module *obligations* tiered (§4.3), not anatomy wholesale.
  Abandon Proxy-singleton `deps.ts` + `as any`, `Dummy*` in prod
  wiring, camelCase mounts, implicit multi-module mounts.
- **Mobile (avuny-books):** cleaner shell *concept*, not cleaner
  code — route groups, server-gated tabs, org switcher + user
  popover header, refresh queue, EN/AR RTL. But generated client
  absent, split token keys (interceptor never sees stored token),
  duplicate org contexts, dead template nav, AGENTS.md mandating
  nonexistent packages, zero tests/captures, template identity +
  committed native dirs/debug.keystore, Expo 56 vs platform 54,
  hardcoded strings. **Migrate concept with fixes; do not copy.**

### Platform assets already existing (do not rebuild)

Guidance skeleton (pointers-only root `AGENTS.md` ≤60 lines,
layered AGENTS.md — audits counted 40 and 41; **recount at filing,
retrofit report is the proof**, no count is asserted here —
`.agents/{rules,roles,skills,workflows}`, thin-host surface law,
guidance-check, lane templates, OpenAPI/Orval drift CI; only 3
skills: `review`, `headless-features`, `api-hono-routes`).
`packages/web-ui` already holds migrated sidebar/navbar blocks
with tests; ERP web is header-only scaffold and does not consume
them — next web slice is composition. Platform root chrome and
`beforeLoad` + return-to guard are cleaner than books; keep.
ERP api composition (factory + Worker entry + fail-closed
`parseEnv` + override-guarded registry) is books-cleaned;
canonicalise platform's. `packages/mobile-ui` exists; PR #179 is
the ERP mobile sign-in host (held, finding-1). Workout surfaces
are placeholders.

### Conflicts recorded, not silently absorbed

- **D-0009 (accepted 2026-12-25):** settings → staging proof →
  generators (`turbo gen`, 2027-01-11) → workout regenerated
  (2027-01-13). Shells/generators now amend sequencing **and**
  possibly tool. Q0 amendment record (T3) merges **before** any
  generator or structure-doc slice is filed as implementable.
- **#83/v0.1.0:** criteria fixed; freeze clause mechanised in
  every slice (§7.1), not asserted.
- **D-0001 (accepted, owner, 2026-12-21):** workout + erp only;
  "start with workout; empty structure before any migration."
  This programme sequences the ERP web shell exemplar first
  (§6 step 2, Q10–Q11) and defers workout regeneration to Q28,
  which conflicts with that ordering, so the conflict is
  registered as proposed decision **D25** (§2) and no Q0 or ERP
  shell work proceeds before Khaled rules it. The `product`
  generator is tooling; creating HR/tax products amends D-0001
  — explicit non-goal.
- **T3:** `docs/structure/**`, AGENTS templates, generator
  templates, new skills are classified **T3 up front** in Q0 (they
  bind every future app as rules do; doubt classifies up). T3 =
  dual exact-head records + **Khaled approval at each exact head;
  there is no batch approval**. Cost stated plainly: this
  programme as queued creates **22 normative PRs = 22 owner
  exact-head approvals** (T3-marked Q0–Q4, Q6–Q9, Q14–Q17,
  Q19–Q27 in §7.2; Q13 is explicitly non-T3 app-local tooling
  under Q7/Q14 conventions — any new normative template or
  convention in Q13 reclassifies it T3 in Q0, making 23), on top of the queued #337
  approval and board-pointer reconciliation. Pointer
  reconciliation sequences before new normative docs so they do
  not inherit stale board pointers.

---

## 2. Owner decision register (Khaled rules; silence is not approval)

One consolidated register. Every architecture choice the audits
labelled "exact default" is here as a **proposed default** with
alternative, cost, and slices blocked. Exact defaults are only
what standing law already fixes: kebab-case, permission grammar
`action:resource`, contracts = codes + message keys only,
thin-host law, guidance budgets, PBKDF2-100k, proof before
version, author never merges own PR. Everything else waits.

**D1 — D-0009 amendment / sequencing.** Proposed: amend narrowly
— contract/matrix prep as report-only parallel to #83; shell and
generator implementation after #83 proof merges; staging target
unchanged; amendment states what is displaced (nothing in staging
under this default) and the T3 classification + approval cost.
Alt A: shells/generators fully before staging (staging slips;
stamp-from-proven-staging rationale lost). Alt B: keep D-0009,
docs/prep only now (shell waits weeks). Blocks: Q0 records it;
implementation start of Q6–Q28, Deltas A/B.

**D2 — #53 pause: exact list, reactivation, 024's next lane.**
Proposed pause list: (a) new HR contracts/db/api/web prep;
(b) new tax work beyond merged #311/#312; (c) #53 party/unit/item
contract+db+api+web prep beyond what the org shell consumes;
(d) any future-domain contract prep without a named shell
consumer. **Paused, no carve-out:** #333 organization + membership
contract preparation and tenancy/RBAC expansion pause with #53
under Khaled's auth/app-shell reprioritisation; the only
exception is a specifically named, demonstrably required
auth/session or app-shell boot code change, recorded by a
primary owner-authored ruling via coordinator 013 — no broader
prep is claimed on a relayed or inferred approval. Merged prep (#311/#312,
#188, #194, #298, #338) stays, unconsumed, with expiry review at
the earlier of shell-exemplar proof or 30 days after Q0 merges.
Reactivation trigger: ERP web shell exemplar merged + sidebar
contract (Q2) ruled + Khaled/coordinator delta naming the
resumed item and its consumer. 024's next single active issue:
#39 if D5 ruled, else coordinator assigns at pull — parking frees
WIP only when coordinator records it. Alt: kill outright (lose
prep context) or keep prep (contradicts shell-first; prep
without consumer/expiry violates lane law). Blocks: Delta D.

**D3 — Organization URL shape.** Proposed: TAKE books
`/organization/$orgId/…`. Alt `/org/$orgId` (unnamed divergence,
every books reference needs translation). Blocks: Q11, Q16.

**D4 — Sidebar source timing + static-placeholder status.**
Proposed: authority contract first (Q2, §3.1); shell exemplar
(Q10) may use a static typed table **labelled temporary fixture
with expiry** (expires when Q12 server module merges or 30 days
after Q10, whichever first), restricted to destinations that
already exist, **no locked/plan items in static phase**, never
called the server contract, never a second authorization truth.
Alt: server-driven from day one (shell waits on Gate G0).
Blocks: Q10, Q12.

**D5 — Admin shape (#39).** Proposed: decide when ERP shell
lands; options separate app kind with own tree / web flavour /
role-gated area in erp/web. Until ruled: **no admin flavour in
`web-app` generator spec, no admin structure doc, Delta C
blocked** (prep report only). Alt: rule now (couples shell
schedule to operator-boundary design). Blocks: Delta C, Q21.

**D6 — Gate G0 tenancy (#56/#57, draft #246, D-0007).** Proposed:
shell proceeds UI-only and pre-decides nothing; app-local types
are only for temporary/static fixtures and UI rendering — the
API wire contract stays in `products/erp/packages/contracts`
unless an explicit owner ruling plus a decision-recorded
exception lands before Q12; contracts-package promotion is its
own later slice (Q12 note). Alt: rule
G0 now (server sidebar unblocked sooner, schedule coupled).
Blocks: Q12 data wiring, Q11 phase-2 data.

**D7 — Mobile source pin.** Proposed: confirm `avuny/avuny-books`
branch `feat/user`, path `apps/mobile-app`, pinned `d5c5cdba`, as
books-first source beside `avuny/books`, concept-only. Alt:
informal inspiration (TAKE/FIX citations have no standing).
Blocks: Delta B standing.

**D8 — Expo SDK.** Proposed: stay Expo 54/RN 0.81 for shell v1;
56 upgrade is its own slice. No committed native dirs/keystore;
`app.config.ts` identity per product/env; EAS profiles named
without store-account assumptions. Blocks: Q18, Q23.

**D9 — Decision 17 / finding-1 (PR #179).** Proposed (standing):
approve Maestro capture-only + root `packages/mobile-capture`
home + two workflow files in citable words via 013; D-0017 stays
PROPOSED until then. Mobile capture slices are **blocked-on-
ruling in their slice text**; until citable, mobile shell closes
on unit/int proof + named capture limitation, or waits — no
parallel capture path. Blocks: #179 press, Q18 captures, Q23.

**D10 — Generator engine (one proposed default; contradiction
resolved here).** Proposed: **custom narrow Node CLI core**
(`scripts/gen/`, ESM `.mjs`, spec-first, non-interactive,
plan/validate/apply with §5.2 safety contract); `turbo gen` only
as optional later human wrapper that writes a spec and shells to
the CLI. Evidence: Turborepo gen is Plop-based, prompt-first, no
plan/dry-run/idempotency/transactionality, ESM-dependency limits;
Plop is a file-emission library, not the agent contract; Hygen
stale since 2022. Alt: honour D-0009's named `turbo gen` (prompt
answers unreviewable; contract hand-built around Plop anyway).
Either way Q0 records the amendment (tool + timing). Fallback if
core cannot meet §5.2 within cap: Plop for emission under the
custom spec/plan layer — never prompts as truth. Blocks: Q14+.

**D11 — Structure docs home + tier.** Proposed: `docs/structure/`
one file per app kind + index, **T3** (see §1 cost). Alt: fold
into surface AGENTS.md (budgets cannot hold trees) or T2
(binding structure without owner approval). Blocks: Q1, Q6–Q9.

**D12 — Board pointer / T3 queue.** Proposed: templates/docs
never hard-code board numbers (board-pointer file; grep-enforced);
board-pointer reconciliation lands before new normative docs so
no document inherits a stale board as authority. Blocks: Q6–Q9.

**D13 — Generator spec format.** Proposed: JSON spec per
invocation + flag sugar compiling to same spec; JSON Schema per
generator, `additionalProperties: false`; spec linked in PR body.
Alt flags-only (unreviewable shell strings). Scope includes the
§5.1 naming/token-context/reserved-name/message-key
(`<namespace>:errors.<CODE>`) formats — proposed defaults under
this decision, not standing law, until ruled. Blocks: Q14, Q15.

**D14 — Generated-code ownership.** Proposed: scaffold-once then
app-owned; only `*.gen.*`/snapshots/catalogue renders are
regenerate-and-drift-check. Alt regenerate-forever (hand edits
lost). Blocks: Q14+ template design.

**D15 — Codex round cap = escalation, never closure.** Standing
gate vocabulary only (§7.1): dispositions **FIXED / NOT
APPLICABLE / DEFERRED-TINY**, dual reviewers verify, waiver
Khaled only naming PR+head. Proposed cap: 3 rounds then escalate
disagreement to Khaled in one line; cap never manufactures
"satisfied", never downgrades P0/P1, P0/P1 are never
DEFERRED-TINY without Khaled waiver. Alt uncapped (ping-pong).
Blocks: every slice acceptance.

**D16 — Generator proof target (one, picked here).** Proposed:
**workout regeneration** (D-0009's named proof) as Q28, after
app generators exist. Golden fixtures are tooling proof, not
product proof; throwaway-product proof is rejected (proves
generation, not a kept app). Blocks: Q28.

**D17 — Canonical homes moved out of "exact":** `src/shell/`
home, feature naming `<name>-module` on **both** web and mobile
(surface subfolders differ; §4.4), nav-types home (wire shape in
contracts only after D6; rendering types app-local; no duplicated
truth), provider order, package naming `@avuny/<product>-<app>`,
admin tree (D5). Proposed as in §4 matrix; each element blocks
the slice that stamps it (Q6–Q8 docs, Q10/Q18 shells, Q15–Q17
generators). Alt per element named in Q1 matrix review.

**D18 — Locked-item disclosure + sidebar cache.** Proposed:
locked items shown only where plan signpost policy explicitly
allows, never revealing modules an org cannot know about;
sidebar response `private, no-store` unless proven otherwise;
message keys (not translated strings) + closed icon registry +
explicit sort keys; unknown kind/icon fails closed with named
fallback + telemetry, never blank link/crash. Blocks: Q2, Q12.

**D19 — Org identity propagation.** Proposed per §3.2: web route
param is routing truth, API org selector verified against
membership server-side on every org-scoped operation (header is
untrusted selector, never authorization claim); mobile persisted
selection is cache, re-verified on boot/deep link. Blocks:
Q3, Q11, Q18.

**D20 — Mobile session policy pointers.** Proposed §3.4 contract;
lifetimes/rotation/reuse response are server policy pointers,
offline-logout revocation queueing and biometric binding are
owner calls inside Q4. Blocks: Q4, Q18.

**D21 — Generator validation dependency.** Proposed: use existing
repo validator if it runs in generator runtime, else add **one
maintained dependency deliberately**; hand-rolled JSON Schema
validation is banned. "Zero new deps" is not a virtue here.
Blocks: Q14.

**D22 — Structure-version + migration.** Proposed: per-generator
version + structure version; template change states migration
for existing apps (none/manual/codemod); `gen agents --check`
reports version lag, never rewrites human code/exceptions.
Blocks: Q9, Q14, Q27.

**D23 — Tablet / notifications / deep links (mobile).** Proposed:
phone-only v1 explicitly (no rail), deep-link contract designed
in Q8, notifications reserved seam with expiry, neither in
generator v1 outputs beyond the seam. Alt: specify rail now
(proof cost before consumer). Blocks: Q8, Q18, Q23.

**D24 — Scope beyond capped v1.** Anything beyond §6 (extra
generators/skills, CRUD, db/migration generator, HR/tax
contracts) needs explicit scope ruling naming what it displaces.
Blocks: any Q21+ pull without named consumer.

**D25 — D-0001 amendment / start-with-workout ordering.**
Proposed: amend D-0001 narrowly so the ERP web shell exemplar
(Q10–Q11, inside the existing #324 lane) may precede workout
regeneration (Q28), while the workout + erp product limit and
the empty-structure-before-migration clause stay in force for
every new app or product. Alt A: honour D-0001 as written —
workout structure and regeneration first, ERP shell exemplar
after, with the delay to #324 stated by the coordinator. Alt B:
keep D-0001 and drop the ERP-first exemplar from capped v1.
Blocks: Q0 records the ruling; implementation start of Q10–Q11
and any ERP migration slice. Silence is not approval, and the
accepted D-0001 text governs until Khaled rules.

---

## 3. Contracts before shell code (decision artefacts Q2–Q4)

Shell work was sequenced before the tenancy identity contract it
depends on. These contracts are written and ruled **before**
shell implementation slices pull; implementation may wait, the
contract may not.

### 3.1 Sidebar/navigation authority contract (Q2)

Request identity source; membership check; permission grammar
`action:resource`; plan/module semantics; locked-item disclosure
(D18); cache policy `private, no-store` default, locale variance
(message keys, D18), permission-version variance; ordering via
explicit sort keys; closed icon registry; unknown kind/icon
fail-closed fallback + telemetry; contract versioning; badge
counts are permission-checked data, not nav decoration.
**Client hiding/disabling/locking grants nothing:** every
destination route and API operation re-checks membership +
permission server-side; `ModuleRouteGuard` is never the
enforcement point; direct URL/deep link to hidden/locked
destination returns the ruled refusal, not data. Settings bypass
is layout bypass only — org identity, permission, return-to and
capture states still resolve. Static placeholder per D4 only.
Int tests: non-member refused; member without permission gets no
item; locked disclosure matches policy; other org's sidebar not
fetchable by changing `$orgId`/header; stale permission after
revocation refused on destination even if sidebar cached.

### 3.2 Org identity: one truth per surface (Q3)

Web: route param `$orgId` is routing truth; selected-org context
is cache/switcher aid only; API org selector (path or
`x-organization-id`) is an **untrusted selector verified against
membership on every org-scoped operation**. Mobile: persisted
selection is cache, re-verified before rendering org data.
Boot/deep-link state machine: no session → sign-in with safe
return-to; session + org in URL/link → verify membership before
rendering; session + no org → picker/onboarding; stored org
inaccessible → clear selection, route to picker, never silently
fall back to another org's data. Multi-tab: two tabs in
different orgs must not fight through shared storage; route-
scoped identity wins. Tests: mismatch, revoked membership,
deleted/suspended org, deep link into another org — both
surfaces. Mobile dynamic tabs: shell-config declares max primary
tabs + overflow/hub rule, hidden-tab deep-link refusal, nested-
stack reset policy per org switch, restoration after process
death.

### 3.3 Org-switch purge race contract (Q3, tested in Q11/Q18)

Org switch is an identity change, not navigation. Query-key law:
every org-scoped key includes product + org id + session/
permission epoch; user-scoped keys include user id; key factory
enforced by generator/lint, hand-written org-scoped keys refuse
review. Switch sequence: cancel in-flight org-scoped queries/
mutations where cancellable → increment epoch so late responses
are discarded → clear org-scoped + persisted cache → clear
drafts/uploads/search/recents/toasts unless explicitly org-keyed
and retained by policy → navigate. Remount keys are presentation,
not the security mechanism. Sign-out/session-expiry use the same
purge plus session clearing; account switch on shared device
inherits nothing (language/theme exceptions named explicitly).
**Race test (acceptance, both surfaces):** start slow org-A
request, switch to B, release A response, assert A data never
renders and is not written into B cache; repeat for mutation
completion and persisted-cache rehydration. Per-query-class
defaults: auth/membership/sidebar short-stale/no-store, no retry
on 401/403, mutation retry only with idempotency (books
staleTime/retry defaults are not shell-safe and are not copied).

### 3.4 Mobile session contract (Q4)

Sole token owner (one session module, one definition site for
storage keys, grep/lint enforced); secure-store keys +
accessibility class; access/refresh lifetimes as server policy
pointers (D20); rotation + reuse response; single-flight refresh
across resume/background and concurrent 401s (one refresh);
full clear of session + org cache on refresh failure/logout;
expiry routing preserving only safe return-to; ban on tokens/
user payloads in AsyncStorage. Retry law: only idempotent
requests auto-retry after refresh; mutations need idempotency
key or surface recoverable error — mutator never silently
replays. Tests: concurrent 401s → one refresh; reuse/failure
clears all; expired deep link → sign-in; offline logout per D20.

### 3.5 Behaviour proof beyond captures (every shell slice)

Captures prove pixels, not behaviour. Shell acceptance includes:
keyboard-only navigation, visible focus, focus trap/return
(drawer/sheet/popover), skip-link target, route-change
announcement, `aria-current/expanded/controls`, icon-only
labels, 200% zoom/reflow, reduced motion, long EN/AR labels,
bidi isolation for org/user names, Arabic plurals + number/date
formatting, persisted-locale boot, empty/error/locked/denied/
expired states, session expiry mid-navigation, org-switch race
(§3.3). RTL proof is semantic: sidebar side, navbar order,
back/forward icons, drawer origin, tab order, logical properties
asserted; physical left/right in shell code lint-refused unless
named. Settled marker = session + membership + sidebar + locale
+ theme resolved; capture fails if marker fires over skeleton/
legacy nav; no legacy→mode swap in v1. Search/command-palette/
workspace-switcher are later slices, not shell v1 acceptance.
Mobile capture authority named explicitly per D9.

Dark and light are both first-class, per
`docs/frontend-standards.md` and `.agents/rules/70-frontend.md`.
Shell acceptance requires measured AA contrast for both
palettes and inspected exact-head captures in every
EN/AR × dark/light combination (four combinations minimum).
The settled marker proves the shell resolved; it never
substitutes for inspecting the captures, and no shell slice
passes on one theme, one locale, or token values alone.

---

## 4. Canonical matrix and trees (proposed, D17; Q1 reconciles)

One matrix before any generator slice; contradictions resolve
here, not in implementers. Generator output must equal canonical
anatomy (incl. tests, i18n/permission seams) or the anatomy is
wrong. Docs link to golden-fixture trees; they do not restate
trees templates own (§5.4).

| Kind | Home | Required | Forbidden | Generator | Doc | Proof |
|---|---|---|---|---|---|---|
| Product | `products/<p>/` | AGENTS.md, README, chosen surfaces only | db/contracts packages by default; HR/tax creation w/o D-0001 amendment | `product` Q24 | product (in Q1 matrix) | fixture + D24 consumer |
| Server app | `products/<p>/api/` | composition root, env fail-closed, intl en/ar, registry seam, AGENTS.md, exact scripts | placeholder scripts; secrets in env example | `server-app` Q22 | Q7 | typecheck/test, env test |
| Web app | `products/<p>/web/` | §4.4 tree, shell, captures baseline, AGENTS.md | copied web-ui blocks; hard-coded nav; admin flavour until D5 | `web-app` Q21 | Q6 | §3.5 + captures |
| Admin | **undecided (D5)** | — | emitting both shapes | blocked | blocked | Delta C |
| Mobile app | `products/<p>/mobile/` | §4.5 tree, session owner, AGENTS.md | local ui fork; native dirs; Expo-web captures | `mobile-app` Q23 | Q8 | §3.4/§3.5 tests |
| Web feature | `src/features/<name>-module/` | barrel, types, `*-api.ts` sole client importer, components/lib, tests, i18n keys | route importing non-barrel; hardcoded strings | `web-feature` Q16 | Q6 | typecheck/test/capture entry |
| Mobile feature | `src/features/<name>-module/` | screens/components/forms/list/details, `<name>-api.ts`, tests, i18n keys | direct axios; local primitives; hardcoded strings | `mobile-feature` (post-v1, D24) | Q8 | tests + parity |
| Server module | `api/src/modules/<m>/` | tier anatomy §4.3, SPEC.md, permissions/errors, tests | Proxy deps; `Dummy*`; repo called from routes | `server-module` Q17 | Q7 | int tests, guard |
| Hono route | `…/<m>/hono-routes/<verb>-<noun>.route.ts` | contract schemas, exhaustive error map, permission, test seam | inline schemas; camelCase mount | `hono-route` Q15 | skill pointer | OpenAPI/client drift |
| Contract module | product contracts pkg | codes + message keys only, en/ar catalogue entries in api intl | translations in contracts | `contract-module` (post-v1, D24) | Q7 | parity test |
| Package | product pkgs default; root `packages/` earned | AGENTS.md, README, exact scripts, public seam | universal w/o second consumer + ruling; universal db | `package` Q25 | Q1 matrix | typecheck, gate refusal |

Generated `package.json` scripts are enumerated per kind in Q1;
CI counts `NOT-YET` markers and fails if a generated app claims
build/test/captures it does not run. Feature naming is
`<name>-module` on both surfaces (D17); asymmetry is subfolder
anatomy only, justified in Q1. Product generator creates **no**
db/contracts skeletons unless spec explicitly requests them and
used-only/promotion law is satisfied.

### 4.1 Product

`products/<p>/{AGENTS.md,README.md,api/,web/,mobile/,packages/}`
— only surfaces/packages the product has earned. Promotion to
root `packages/*` at second real need; copying one product's
shell into another banned (generator stamps both from one
template, once Q21+ exist).

### 4.2 Docs / AGENTS / skills — one home per fact (§5.4 matrix)

`docs/structure/` (index, server-app, web-app, mobile-app,
generators catalogue rendered from manifests) + root AGENTS one
pointer line. Per-app AGENTS.md generated ≤100 lines (package
≤80): inheritance chain, structure pointer, seams, generate-
don't-hand-scaffold table, skill pointers, **one** workflow-index
pointer + **one** board-pointer pointer (no board numbers, no
role roster copies, no workflow restatement), exact proof
commands, delimited human-exception section. `gen agents
--check` compares **generated sections only**; exception section
is never rewritten; drift vs exception is distinguishable by
delimiters + structure-version (D22). Existing AGENTS files cured
by report + named fixes (Q9), never regenerated wholesale;
recount at filing. Skills v1 cut to generators that ship, each
skill landed **in the same slice as its generator** (Q15–Q17,
later Q21–Q26) plus `migrate-from-books` (Q19, consumer Deltas
A/B) and `captures-proof` update (Q20, consumer shell slices).
No `create-product/package/structure-docs` skills before their
generator/consumer exists.

### 4.3 Server app + tiered module anatomy

Platform composition canonicalised (factory, Worker entry,
fail-closed `parseEnv`, override-guarded registry, OpenAPI
constant bytes). Module tiers — generator spec requires tier,
structure doc states when each is allowed:
- **read-model** (routes + query service + types/errors/
  permissions + tests) — sidebar/navigation (Q12) proves this
  tier; no invented repository/mapper for static/seeded nav.
- **aggregate** (full service/repo/mapper/rules/deps/SPEC).
- **kernel-adapter** (host mounting a package, e.g. auth).
Non-negotiables per tier: permission-check location, transaction
owner, audit owner, exhaustive error codes, repository never
called from routes, cross-module only via public index/service,
no Proxy singleton, no `Dummy*` prod wiring, kebab mount owned
by one module, overrides named with reason. Route-registry
generator (Q13) proves mount uniqueness, override reasons,
drift failure, no mounting outside owned prefix without override.

### 4.4 Web app / shell / feature (admin excluded until D5)

Tree as audited: thin routes, `_authenticated` guard, org
segment (D3), `src/shell/` (layout, sidebar, navbar, switcher,
settled marker; rendering types app-local until D6), features
`<name>-module/`, generated client only in `src/api/`, i18n/lib.
Enhancements: shell not buried in organization feature; closed
icon registry; one nav truth; settled marker §3.5. TAKE org
route tree/settings-bypass-as-layout, sidebar concept, web-ui
blocks; FIX guard/root (keep platform's), org truth = route
param; ABANDON POS/billing frame in generic shell, hard-coded
header links, typo filenames/inferred markers (grep gate, e.g.
`langauge-provider` must never appear).

### 4.5 Mobile app / feature

Thin-host Expo Router tree as audited: route groups
`(auth)/(app)/(onboarding)/(tabs)`, nested stack per tab,
`src/shell/` (shell-config, header, switcher, user menu, guards),
features `<name>-module/`, `lib/` session/storage-keys/mutator/
query-client, i18n with pluralrules + persisted locale, generated
api committed + drift-checked. Phone-only v1 (D23). TAKE route-
group concept, server-gated tabs, header pattern, refresh-queue
shape; FIX §3.3/§3.4 contracts, i18n/theme single source, SDK pin
(D8); ABANDON tree copy, local ui, duplicate contexts, dead nav,
parallel workspace routes, unpromoted package names, PowerSync
default, Expo-web captures.

### 4.6 Package

Product-scoped default, universal earned; kinds
`logic|contracts|db|ui`, `db` product-only; contracts codes +
message keys only, translations in api intl, en/ar parity.

---

## 5. Generator contract and safety (Q14 core; D10/D13/D14/D21)

### 5.1 Invocation and naming

`pnpm gen <name> --spec <file.json> [--dry-run] [--json]`; flag
sugar compiles to same spec. Schema per generator,
`additionalProperties: false`, validated by existing repo
validator or one maintained dependency (D21) — never hand-rolled.
Naming: kebab regex for product/app/feature/module; reserved
names refused; permissions `action:resource` kebab; message keys
`<namespace>:errors.<CODE>` (format proposed under D13, not
standing law); route paths kebab, `:param` camelCase only.
Reserved-name list and token contexts likewise sit in D13/D17
scope until ruled. Templates plain files, closed `{{token}}` set,
no logic/partials; conditionals in manifests/plan. Binary assets
copied from named asset dir only.

### 5.2 Safety contract (acceptance, not examples)

- **Path safety:** every output resolved under repo root; refuse
  absolute paths, `..` traversal, symlink traversal, case-fold
  collisions, reserved names, writes outside declared roots.
  Malicious-spec tests required.
- **Token contexts:** each token declares context (`identifier`,
  `kebab`, `string-literal`, `json-string`, `markdown`,
  `path-segment`) with escaping/refusal rules. Golden cases:
  quotes, braces, backticks, `${}`, Arabic display names.
- **Append/merge identity:** entries carry stable keys; parse
  target format where feasible (JSON/JSONC, route registry,
  capture list) — no naive JSON merge (array clobber, duplicate
  keys, prototype pollution refused/tested). Marker-only append
  only in generator-owned formats, duplicate-identity tests after
  reformatting/sorting/human edit.
- **Apply protocol (recoverable, not atomic):** a sequence of
  per-file renames is not a multi-file transaction, so this
  contract promises deterministic recovery, never atomicity.
  Before any target write, the generator takes the run lock,
  refuses or explicitly reports dirty target paths, and writes
  a durable journal under a generator-owned directory: the plan
  hash, every target path with its before-hash (or absence) and
  planned after-hash, a backup copy of every file it will
  modify or delete, and the complete final after-image of every
  file it will create or modify (or an immutable
  content-addressed staged blob plus the exact template, spec
  and version that reproduce it) — a planned after-hash alone
  cannot reconstruct after-content once a staged temp file has
  been renamed into its target, so committed recovery repairs
  from the persisted after-images, never from hashes. The
  journal, backups and after-images are flushed to disk (fsync
  each file and its directory) before the first rename, and
  after-images are retained until every after-hash verifies
  and cleanup itself is durable. Deletion is explicit: a file
  slated for removal is first renamed to a durable tombstone
  name beside its target (temp-fsync, rename, directory-fsync
  order), the tombstone is unlinked only after the commit
  marker is durable, and the containing directory is fsynced
  after the unlink; uncommitted recovery renames tombstones
  back, committed recovery re-removes any tombstone or target
  that reappears, each step idempotent. Durability
  order is explicit and total: each temp file is written beside
  its target and fsynced (file, then its directory entry) before
  it is renamed; after each rename the containing target
  directory is fsynced (or a platform-supported equivalent
  durability barrier is used) so the rename itself is durable,
  not merely issued. Only after every rename and its directory
  fsync succeed does it write the commit marker, fsync the
  marker file, and fsync the journal directory — the commit
  marker must never become durable before the renames it
  commits. Cleanup of backups and journal happens last, with
  the same file-then-directory fsync order. Startup recovery is
  deterministic, idempotent and fail-closed: a journal without
  a commit marker means the apply did not commit, so recovery
  restores every backup, removes every created file, verifies
  before-hashes, and only then deletes the journal; a journal
  with a commit marker means the apply committed, so recovery
  verifies every after-hash — and on any mismatch (a rename
  that did not survive, a truncated or reverted target) it
  repairs from the durable journal and backups to the exact
  after-tree (re-applying the recorded after-content for
  created/modified files and re-removing deleted ones, each
  with the temp-fsync, rename, directory-fsync order above),
  re-verifies every after-hash, and only then finishes
  cleanup; if repair cannot reach the exact after-tree it
  stops, keeps the journal, and reports the mismatch by path —
  never silent cleanup over a mismatched tree. Recovery may be re-run any
  number of times with the same result, and a normal run
  refuses to start over an unrecovered journal. The run lock
  is acquired atomically — exclusive-create (`O_EXCL`) semantics
  or a supported OS advisory lock, never check-then-create —
  and held across planning, apply and recovery; pid/host/start
  metadata is diagnostic only and proves nothing about
  ownership. A stale lock is taken over only through the same
  atomic primitive after journal recovery has run and the
  recorded owner is demonstrably gone (dead pid on the same
  host, or a coordinator-named takeover recorded in the
  journal), so takeover cannot race a live owner — never by
  blind deletion or age alone. A two-simultaneous-writers test
  is acceptance: exactly one writer acquires the lock and the
  other exits with a named refusal and zero writes. Kill/restart tests are
  acceptance, not examples: kill after journal write, after
  backups, after each rename boundary, after the commit
  marker and during cleanup, then prove recovery restores the
  exact before-tree or verifies the exact after-tree, twice in
  a row. A power-loss/durability model is also acceptance: a
  fault-injection harness that drops every write not covered by
  a completed fsync barrier (after-image blob, temp file,
  target directory, tombstone rename, tombstone unlink, marker,
  journal directory) at each protocol boundary — every file,
  rename, delete and directory boundary — must
  prove recovery still reaches exactly the before-tree
  (uncommitted) or exactly the after-tree (committed, via the
  repair path above) — process-kill recovery alone does not
  satisfy this contract. Line endings/executable bits preserved; human-modified
  generated files refuse. Result distinguishes `planned` /
  `applied-unproven` / `proof-passed` (proof only after named
  commands actually run). Post-steps printed, never silently
  run; generator never commits, never hand-edits lockfile, never
  writes secrets (`.env.example` keys only), never emits
  placeholder scripts. The Q14 T3 design approves this protocol
  before Q13/Q14 implementation relies on the guarantee; the
  protocol-design part of Q14 therefore pulls forward ahead of
  Q13's apply path, and Q13's plan/dry-run work may proceed
  meanwhile but its write path does not merge before that
  approval.
- **Refusals:** exit 2, named reason, **zero writes** — traversal,
  symlink, duplicate operationId/path, duplicate append identity,
  unknown spec key, reserved name, missing en/ar, universal
  package without ruling, existing different content, marker
  missing/duplicated, concurrent run, dirty target, unrecovered
  journal from an interrupted apply. Idempotent
  re-run = empty plan, exit 0. `--dry-run` unified diff, writes
  nothing (asserted).

### 5.3 Fixtures and proof

`scripts/gen/fixtures/<generator>/<case>/` spec + expected.
Assertions split: exact bytes for security/contract files,
parsed-structure for JSON/YAML, typecheck/test for generated
code — not byte-for-byte theatre. Golden update requires PR-body
disposition (what changed, why). `pnpm gen:check` = fixture
tests + catalogue render drift + version consistency (D22) +
guidance-check. No golden fixture *product* in CI as programme
proof (D16); fixtures only for shipped generators.

### 5.4 One-home ownership matrix (review blocker if violated)

Structure doc owns layout/seams; rule owns must/must-not; skill
owns procedure; manifest owns inputs; template owns bytes;
AGENTS owns app deltas + pointers. A fact in two homes is a
review blocker. Structure docs link fixture trees, never restate
them; if a tree appears in docs, CI renders it from fixture or
fails. Guidance-check extensions (Q6): orphan, front-matter
(`template-version`, `verified-against` SHA/date), board-number
grep, catalogue render equality. Template PR = surface-owner
review + fixture update + doc update same PR, or CI fails.
Documentation role owns `docs/structure/`; generator builder
owns `scripts/gen/`; surface owners own app templates.

### 5.5 Non-goals v1

Db/migration generator, CRUD generator, HR/tax contract
generators, interactive prompts for agents, whole-app copying,
placeholder scripts, admin generator (D5), notifications build
(D23).

---

## 6. Capped v1 sequence

1. **Q0** D-0009 amendment merges (T3), recording the D25
   D-0001 ruling with it → **Q1** canonical matrix + **Q2–Q4**
   sidebar/org/session contracts ruled.
2. **Q10–Q11** ERP web shell exemplar hand-built into #324
   (existing blocks, §3.1–§3.3/§3.5 proof), only after D25 is
   ruled, Q2+Q3 contracts are ruled (Q10; D4 waiver with expiry
   is the only exception) and Q3 is ruled (Q11). No generator
   yet.
3. **Q12** server sidebar read-model module + **Q13** route-
   registry generator (books-adapted, mount/drift/int proof).
4. **Q14** generator core (§5.2) + exactly three generators with
   real consumers: **Q15 `hono-route`**, **Q16 `web-feature`**
   (#50 consumer), **Q17 `server-module`** — skill in same slice.
5. **Q18** mobile shell core on #179 host after D9, §3.3/§3.4 proof.
6. Only then **Q21–Q28** app/product/package/agents/skill
   generators, catalogue render, workout regeneration (D16) —
   each with named consumer + expiry if unused (D24).

Structure docs Q6–Q8 and AGENTS Q9 land alongside steps 1–2 as
their consumers appear (one doc per slice), after Q0 and pointer
reconciliation. Anything beyond this is D24 scope ruling.

---

## 7. Queued slices — unbundled, separately closable, none Ready

### 7.1 Common slice contract (applies to every Q/Delta slice)

- **Queue/WIP:** queued in #129 only; enters Ready only when its
  named waited-behind Ready item closes/parks (Ready 10 > WIP 9
  verified live); coordinator names single active issue per owner
  at pull (032 currently holds #324+#36+#83, 024 holds
  #53+#333+#39 — no stacking a fourth); prep carries consumer +
  expiry below; re-verify dev head, duplicate search, labels,
  AGENTS count, exact script names at pull; grounding SHA in body.
- **#83 freeze clause (mechanised, copied into every slice):**
  implementation PR after #83 proof merges, or earlier only with
  coordinator named-limit proving it cannot disturb proof exact
  heads (#179, #83 criteria, capture/workflow files). Freeze list
  until proof: root `AGENTS.md`, `.github/workflows/**`,
  guidance-check, shared registries/lockfile, erp/mobile +
  erp/web proof paths. Report-only prep touching none of these
  may proceed. Shared reviewers/routers are a real cost: slices
  name them below and serialise against #179/#337/#345 trains.
- **Codex gate (standing vocabulary, cite review SKILL §7
  verbatim, never restate rotation from memory):** exact-head
  Codex comment → author disposition per finding **FIXED / NOT
  APPLICABLE / DEFERRED-TINY** → both fleet reviewers verify →
  new head = delta re-review. Satisfied = zero undispositioned
  findings at exact head. Waiver Khaled only, naming PR+head.
  Round cap (D15) escalates to Khaled; it never closes the gate
  or downgrades severity. Author never merges own PR; exact-head
  dual records; proof commands fail loudly, never skip-green.
- **T3:** slices marked T3 need Khaled exact-head approval per PR
  (no batch); queue cost §1. Pointer reconciliation (Delta E)
  before new normative docs.
- **Owners/ETA are a named limit, not yet assigned:** owner and
  reviewer below are roles and ETA is a class because Ready is
  10/9 and naming agents now would stack them. Coordinator 013
  assigns the named owner, named reviewer and merged+closed ETA
  at pull against the live queue; **no slice is filed with an
  agent label or a Ready label before that assignment**. Slices
  listing two owner roles name **one accountable owner + one
  contributing surface** at pull — never two accountable owners.
- **"Blocked on:" semantics:** uniform in §7.2 — the rulings
  (D-ids) and/or slices that must land before pull. Ruling deps
  inherited transitively through a listed slice (e.g. D10/D13/D14
  via Q14 for Q15/Q17/Q24–Q27) are stated once here and not
  repeated per slice.
- **Consumer expiry (Q20–Q23, Q27):** D24 governs — each names
  its consumer at pull and expires/revalidates 30 days after
  filing if that consumer has not pulled it; Q21–Q23 additionally
  wait behind a named consumer before filing as implementable.
- **ETA basis:** class A = one doc/report PR; B = one
  generator/module + fixtures/tests; C = shell exemplar with
  §3.5 behaviour + capture proof. Coordinator sets merged+closed
  ETA at pull from class + T3/Codex queue; classes below are the
  basis, not a promise made while queued.
- **Issue body at filing:** goal/result, scope/non-scope,
  TAKE/FIX/ABANDON/NEW, exact vs proposed (decision IDs),
  acceptance, proof command, risks/rollback, do-not-do, locks,
  waited-behind item, consumer/expiry. Filing approval ≠
  defaults approval.

### 7.2 Q-slices (owner role / reviewer role / ETA class / blocked on / waits behind + consumer-expiry / shared locks)

- **Q0 Amendment record (T3).** Goal: merged record amending
  D-0009 sequence+engine (D1/D10) and D-0001 ordering (D25),
  D2 pause list, D7 pin, T3 classification + approval cost,
  staging displacement stated.
  Owner: documentation. Reviewer: primary docs + second fleet.
  ETA A. Blocks on: D1,D2,D7,D10,D11,D25. Waits behind: #337 T3
  approval queue. Consumer: all Q-slices; expiry: revalidate if
  unmerged 14 days after ruling. Locks: decision records, #129
  pointer only. Q0 scope explicitly excludes any root
  `AGENTS.md` pointer line (freeze list until #83 proof); that
  line, if still needed, lands with Q6–Q9 after the freeze.
- **Q1 Canonical matrix (T3).** Goal: §4 matrix reconciled, exact
  scripts per kind, D17 elements ruled or marked proposed.
  Owner: documentation. Reviewer: surface owners. ETA A. Blocked on:
  D11,D17. Waits behind: Q0 + a Ready closure. Consumer: Q6–Q8,
  Q15–Q17; expiry 30 days if no consumer pulls. Locks:
  `docs/structure/` index, guidance-check.
- **Q2 Sidebar authority contract (T3).** Goal: §3.1 ruled incl.
  D18. Owner: server builder + web builder. Reviewer: security-
  minded primary + second. ETA A. Blocked on: D4,D6,D18. Waits
  behind: Q0. Consumer: Q10,Q12; expiry: revalidate at Q12 pull.
  Locks: contracts seam (app-local until D6), nav types.
- **Q3 Org identity + purge contract (T3).** Goal: §3.2+§3.3
  ruled incl. D19, race-test spec. Owner: web+mobile builders.
  Reviewer: primary + second. ETA A. Blocked on: D19. Waits behind:
  Q0. Consumer: Q11,Q18. Locks: query-key factory, session seam.
- **Q4 Mobile session contract (T3).** Goal: §3.4 ruled incl. D20.
  Owner: mobile builder. Reviewer: primary + second. ETA A.
  Blocked on: D20. Waits behind: Q0, #179 finding-1 for press paths.
  Consumer: Q18. Locks: session/storage-keys, mutator.
- **Q5 Books evidence re-verification (report-only).** Goal:
  load-bearing books claims re-checked at pinned heads
  (`e6456fd`, `d5c5cdba`), stale-snapshot claims corrected.
  Owner: documentation/research. Reviewer: second fleet. ETA A.
  Blocked on: none (prep). Waits behind: Ready closure or report-only
  named-limit. Consumer: Q6–Q8,Q10,Q12,Q18; expiry 30 days.
  Locks: none (no repo writes beyond report).
- **Q6 Web structure doc (T3).** One doc: `web-app.md` + index
  pointer + guidance extensions. Owner: documentation. Reviewer:
  web surface owner. ETA A. Blocked on: D11,D12,D17. Waits behind:
  Q0,Q1, Delta E pointers, #83 freeze for root AGENTS/guidance.
  Consumer: Q10,Q16,Q21. Locks: root AGENTS, guidance-check.
- **Q7 Server structure doc (T3).** One doc: `server-app.md`
  incl. tiered anatomy §4.3. Owner: documentation. Reviewer:
  server surface owner. ETA A. Blocked on: D11,D17. Waits behind:
  Q0,Q1, Delta E. Consumer: Q12,Q15,Q17,Q22. Locks: as Q6.
- **Q8 Mobile structure doc (T3).** One doc: `mobile-app.md`
  incl. D23 phone-only/deep-link/notifications seam. Owner:
  documentation. Reviewer: mobile surface owner. ETA A. Blocked on:
  D8,D11,D23. Waits behind: Q0,Q1, Delta E. Consumer: Q18,Q23.
  Locks: as Q6.
- **Q9 AGENTS template + drift report (T3 template).** Goal:
  §4.2 template, recount, drift report, named stale fixes;
  check-only, exceptions preserved. Owner: documentation.
  Reviewer: primary docs. ETA A/B. Blocked on: D12,D22. Waits behind:
  Q6–Q8, #344/#345/#337 trains (Delta E). Consumer: Q26.
  Locks: AGENTS files (one owner per file), guidance-check.
- **Q10 Web shell composition exemplar (Delta A phase 1, #324;
  criteria only — filed as Delta A comment into #324, never a
  new issue).**
  Goal: `src/shell/` wired from web-ui blocks, static fixture nav
  per D4, settled marker, §3.5 proof including dark and light
  first-class, measured AA contrast in both palettes, and
  inspected exact-head EN/AR × dark/light captures. Owner: web builder (032
  lane, single-active named at pull). Reviewer: web primary +
  second. ETA C. Blocked on: D4, D25 (D-0001 ordering). Waits behind: **Q2+Q3 contracts
  ruled** (or a D4 ruling explicitly waiving Q2/Q3-first with a
  named expiry), #83 proof merge (or named-limit), #324 is the
  waited Ready item itself. Consumer:
  Q11,Q21; static fixture expiry per D4. Locks: erp/web proof
  paths, capture list, web-ui.
- **Q11 Org routes + identity/purge proof (Delta A phase 2,
  #324; criteria only — filed as Delta A comment into #324,
  never a new issue).** Goal: org segment/picker/switcher/settings-layout,
  §3.2/§3.3 tests incl. race + multi-tab. Owner: web builder.
  Reviewer: web primary + second. ETA C. Blocked on: D3,D6 (data),
  D19, D25 (D-0001 ordering, via Q10). Waits behind: **Q3 ruled**, Q10, #83. Consumer: Q12
  wiring, Q16.
  Locks: erp/web routes, query cache, capture list.
- **Q12 Server sidebar read-model module.** Goal: organization +
  sidebar read-model (§4.3), §3.1 int tests, replaces static
  fixture; the API wire contract stays in
  `products/erp/packages/contracts` (app-local types are only
  temporary/static fixture and UI rendering types) unless D6 is
  ruled otherwise with a decision-recorded exception before Q12.
  Owner: server builder. Reviewer: server primary + second.
  ETA B/C. Blocked on: D6,D18. Waits behind: Q2, Q11 contract, Ready
  closure (#56/#57/#333 consumer). Consumer: Q10/Q11 nav source.
  Locks: api registry, OpenAPI snapshot, generated client.
- **Q13 Route-registry generator (tier is path-derived at
  filing, never assumed from this label: non-T3 only if its
  actual diff is limited to app-local tooling under Q7/Q14
  conventions plus existing non-normative test wiring; any
  `.github/workflows/**` path, rule, skill, decision record or
  normative registry/guard/template/convention in the diff
  reclassifies it T3 per §1 and the review skill's tier
  classifier, whatever this slice is called).** Goal: books-adapted scan/
  marker/override/mounts/drift (§4.3). Owner: server builder.
  Reviewer: server primary. ETA B. Blocked on: D10 (conventions must
  not fork Q14). Waits behind: Q12 shape, #50 drift serialisation.
  Consumer: Q15,Q17. Locks: api registry, CI drift job.
  **Acceptance incorporates §5.2 by reference** — path/symlink
  refusal, append stable-identity (incl. after reformat/sort/
  human edit), duplicate-identity refusal, rollback on failure,
  exit-2 zero-writes, idempotent re-run — with tests, even though
  Q13 lands before Q14 core; Q14 later absorbs, never forks,
  these conventions. Q13's write/apply path merges only after
  the Q14 T3 protocol design (§5.2) is approved; plan/dry-run
  parts may land earlier.
- **Q14 Generator core (T3 — core conventions + templates).** Goal: §5.1+§5.2 core, fixture harness,
  `gen:check`; **no generators yet beyond harness proof**.
  Owner: generator builder. Reviewer: primary + second. ETA B/C.
  Blocked on: D10,D13,D14,D21,D22. Waits behind: Q0 merged, #83
  freeze (CI/shared config), Ready closure. Consumer: Q15–Q17;
  expiry: if no generator pulls in 30 days, core is parked with
  named-limit. Locks: `scripts/gen/`, root config, CI, lockfile
  if D21 dependency.
- **Q15 `hono-route` generator + `api-hono-routes` skill update
  (T3 skill).** Goal: §4 matrix route output to the existing
  `api-hono-routes` skill + #314 guard; the same slice **extends
  that skill** with the generator procedure — no second
  `create-hono-route` skill (one procedure home, §5.4); fixtures
  incl. refusals. Owner: generator +
  server builder. Reviewer: server primary. ETA B. Blocked on: Q14.
  Waits behind: Q13, #50 serialisation. Consumer: next real
  route slice (named at pull). Locks: registry append, OpenAPI/
  client regen, `.agents/skills/`.
- **Q16 `web-feature` generator + `headless-features` skill
  update (T3).** Goal: feature anatomy output, #50 consumer
  proof, parity/org-path refusals; the same slice **extends the
  existing `headless-features` skill** — no second
  `create-feature` skill (one procedure home, §5.4). Owner: generator + web builder. Reviewer:
  web primary. ETA B. Blocked on: D3, Q14. Waits behind: #50 (006)
  consumer readiness. Consumer: next ERP web feature (named).
  Locks: i18n/permission catalogues, capture list, skills.
- **Q17 `server-module` generator + skill (T3).** Goal: tiered
  anatomy output (tier required in spec), obligations §4.3.
  Owner: generator + server builder. Reviewer: server primary.
  ETA B. Blocked on: Q14, Q7. Waits behind: Q12 exemplar. Consumer:
  next server module (named). Locks: registry, contracts/intl
  seams, skills.
- **Q18 Mobile shell core (Delta B, #36/#179; criteria only —
  filed as Delta B comment into #36, never a new issue).** Goal: shell-
  config, gated tabs, header/switcher, guards, §3.3/§3.4/§3.5
  proof including dark and light first-class with measured AA
  contrast in both palettes; captures only per D9
  (blocked-on-ruling stated), and where D9 authorises native
  captures they cover EN/AR × dark/light at the exact head and
  are inspected, never inferred from a settled marker. If D9
  does not authorise those captures, Q18 does not pass shell
  acceptance silently: it closes only with the capture
  limitation named in the closing evidence and a follow-up
  slice filed for the four inspected combinations, or it waits
  for the ruling — §3.5 admits no one-theme pass.
  Owner: mobile builder (032/030 pattern, single-active named).
  Reviewer: mobile primary + second. ETA C. Blocked on: D7,D8,D9,
  D23. Waits behind: #179 press → #83, Q3,Q4,Q8. Consumer: Q23.
  Locks: erp/mobile proof paths, capture harness/workflows.
- **Q19 `migrate-from-books` skill (T3).** Goal: used-only,
  kebab, TAKE/FIX/ABANDON/NEW procedure. Owner: documentation.
  Reviewer: surface owners. ETA A. Blocked on: D7. Waits behind:
  Q5, Delta A/B consumer. Consumer: Q10,Q12,Q18 migrations.
  Locks: `.agents/skills/`.
- **Q20 `captures-proof` skill update (T3).** Goal: §3.5 proof
  procedure, exact-head inspection, D9 wording. Owner:
  documentation. Reviewer: web+mobile primaries. ETA A. Blocked on:
  D9 wording. Waits behind: Q10/Q18 consumer. Consumer:
  Q10/Q18 proof; expiry per §7.1 (30-day revalidate). Locks: skills,
  capture config pointers.
- **Q21 `web-app` generator + skill (T3).** No admin flavour
  (D5). Owner: generator + web builder. Reviewer: web primary.
  ETA B. Blocked on: D5 (flavour), Q10 exemplar, Q14. Waits behind:
  named consumer (workout web or new surface, D24); expiry per §7.1. Locks:
  templates, capture baseline, skills.
- **Q22 `server-app` generator + skill (T3).** Owner: generator
  + server builder. Reviewer: server primary. ETA B. Blocked on:
  Q7,Q14. Waits behind: named consumer (D24); expiry per §7.1. Locks: templates,
  env/wrangler seams, skills.
- **Q23 `mobile-app` generator + skill (T3).** Capture config
  gated D9. Owner: generator + mobile builder. Reviewer: mobile
  primary. ETA B. Blocked on: D8,D9,Q18. Waits behind: named
  consumer (D24); expiry per §7.1. Locks: templates, EAS/capture config, skills.
- **Q24 `product` generator + skill (T3).** No db/contracts by
  default (§4); HR/tax creation refused without D-0001 ref.
  Owner: generator builder. Reviewer: primary + second. ETA B.
  Blocked on: Q21–Q23, D24. Waits behind: named product consumer.
  Locks: products tree, workspace globs, skills.
- **Q25 `package` generator + skill (T3).** Promotion gate
  refusal; rulingRef must resolve. Owner: generator builder.
  Reviewer: primary. ETA B. Blocked on: Q14. Waits behind: named
  package consumer. Locks: catalogues, tsconfig/eslint seams.
- **Q26 `agents` generator (T3 — emits the AGENTS template).** Goal: §4.2 emit + `--check` drift
  semantics (D22). Owner: generator + documentation. Reviewer:
  docs primary. ETA B. Blocked on: Q9,Q14,D22. Waits behind: Q9
  report clean. Consumer: Q21–Q24 stamps. Locks: AGENTS files.
- **Q27 Catalogue render + drift hardening (T3 — writes
  `docs/structure/generators.md`).** Goal: generators.md
  rendered from manifests, CI drift, version consistency.
  Owner: generator builder. Reviewer: docs primary. ETA B.
  Blocked on: Q15–Q17 minimum shipped. Waits behind: catalogue
  consumers; expiry per §7.1. Locks:
  `docs/structure/generators.md`, CI.
- **Q28 Workout regeneration proof.** Goal: D16 proof, seams
  only, captures baseline; does not expand #83/v0.1.0. Owner:
  workout surface owner. Reviewer: primary + second. ETA C.
  Blocked on: D16,Q21–Q23 as applicable. Waits behind: #83/bump
  separation, named workout consumer. Locks: workout surfaces,
  capture list.

### 7.3 Delta transfers (no new issues)

- **Delta A → #324 (032):** Q10/Q11 criteria only (never new
  issues); owner unchanged;
  freeze clause; D3/D4/D19/D25 proposed until ruled, and no
  ERP shell implementation before D25 is ruled.
- **Delta B → #36/#179 (032/030):** Q18 criteria only (never a
  new issue) + comparison
  report at pinned `d5c5cdba`; capture parts blocked D9.
- **Delta C → #39 (024):** shape question D5; blocked, prep
  report only; no admin flavour anywhere until ruled.
- **Delta D → #53/#333 (024):** D2 exact pause list including
  #333 (no org/membership prep carve-out; named boot/session
  code only, owner-recorded), reactivation + expiry, 024 next
  lane.
  No PR → coordinator records disposition; silence ≠ pause.
- **Delta E → #142/#144 + docs trains:** transfer delta criteria
  to live owners and close #142/#144, or explicit queue reason on
  #129; sequence #344/#345/#337 pointer reconciliation before
  Q6–Q9; one docs owner per file; #50/hono-skill collisions
  serialised in Q13/Q15/Q16 locks.

### Sequence summary

```
Report-only prep:   Q5 · Q1–Q4 drafting (implementable only after Q0)
Gate:               Q0 amendment (T3) + Delta E pointers + D2/Delta D
Exemplars:          Q6–Q9 docs/AGENTS (one per slice) · Q10→Q11 web (#324)
                    Q12 sidebar module → Q13 registry generator
Generators v1:      Q14 core → Q15 hono-route · Q16 web-feature · Q17 server-module
Mobile:             Q18 on #179 (D9) · Q19/Q20 skills with consumers
Later, consumer-led: Q21–Q28 (D24 each)
Blocked until ruled: Delta C/admin (D5) · Q12 data (D6) · captures (D9)
Nothing Ready until a named Ready item closes/parks (Ready 10 > WIP 9).
```

---

## 8. Filing plan

**Nothing is filed by this draft.** Filing starts only after
Khaled rules the decisions blocking the first slices (or
explicitly files with named defaults still proposed) and
coordinator 013 integrates order/owners against the live Ready
queue. Queue recorded in **#129 only**; the live board (see §1
board pointer) holds fleet state; no new parent issue.

0. **Q5 before books claims are cited:** Q5 re-verification
   report (or a coordinator named-limit stating which claims stay
   unverified) lands before any Delta A/B comment cites books
   behaviour; Q1 may file earlier only if its body cites Q5
   status explicitly.
1. **Q0 first:** amendment PR (T3), register pointer on #129.
   No generator/structure-doc slice filed as implementable before
   it merges.
2. **Delta comments** A–E to existing lanes; each states criteria
   added/covered, owner unchanged, freeze clause, decision IDs.
   Posted via helper as bot only if coordinator routes 038.
3. **New issues only for Q-residue — explicitly excluding
   Q10/Q11/Q18** (criteria only, Delta A/B comments into
   #324/#36, step 2), one per remaining slice (26 Q-issues), lane
   template, full detail in issue (§7.1), labels verified live at
   filing, agent label only once coordinator assigns, **no Ready
   label while queue ≥ WIP limit**, prep consumer + expiry.
4. **First-item verification:** file Q1 first after Q0 merges;
   verify live number/link/authorship/labels/body/decision IDs;
   continue only if result supports rest. Report issue numbers +
   links; PR head SHAs + CI thereafter.
5. **Codex review of slice bodies** before filing, by the only
   mechanism the standing PR-based gate supports: bodies are
   carried in a draft PR (its exact head is the reviewed head)
   or, if coordinator 013 prefers, a router comment on the #129
   queue entry naming the draft revision; findings dispositioned
   FIXED / NOT APPLICABLE / DEFERRED-TINY in the bodies, not as
   later amendments. No gate vocabulary is invented for this.

### What Khaled is asked to rule now

D1 sequencing, D2 exact #53 pause list, D10 engine, D9
finding-1 and D25 D-0001 ordering unblock most. D3–D8,
D11–D24 can rule in same pass or
slice-by-slice; each slice names its blocking decision. Proposed
defaults stand as proposals — silence is not approval.

---

## Appendix A — Review disposition (blocker → where fixed)

### Governance review

| Item | Disposition in this draft |
|---|---|
| B1 Ready 10>WIP 9, prep not free, agent stacking | §1 counts, §7.1 queue/WIP/single-active, every slice waited-behind + consumer/expiry |
| B2 D-0009 gate, engine contradiction | D10 one proposed default + alt/cost; Q0 merges before implementable slices (§6, §8) |
| B3 #83 asserted not mechanised | §7.1 freeze clause + freeze list + shared reviewers/locks per slice |
| B4 T3 understated, per-PR cost | §1 T3 classification + 22 approval cost (Q13 reclassification → 23); Delta E pointer sequencing |
| B5 Owner decisions as exact defaults | §2 register D1–D25; exact = standing law only |
| B6 Duplication of live lanes | §1 duplicate map; Deltas A–E; Q-residue only |
| B7 #53 pause not one decision | D2 exact pause/keep/reactivation/expiry/024 next lane; Delta D |
| B8 Codex satisfied conflicts gate | §7.1 standing vocabulary; D15 cap = escalation only |
| B9 Bundled slices, role owners | §7.2 unbundled; owners/reviewers/ETA are a **named limit** — roles + ETA class now, coordinator 013 assigns named owner/reviewer/ETA at pull, one accountable owner per slice, no agent/Ready label before assignment (§7.1) |
| M1 second tracking home | #129 only, no parent (§1, §8) |
| M2 admin pre-decides #39 | D5, Delta C blocked, flavour removed Q21 |
| M3 sidebar contract pre-decides G0 | D6 app-local until ruled; promotion later slice note Q12 |
| M4 proof target ambiguous | D16 workout only; fixtures = tooling proof §5.3 |
| M5 shared-file locks | Locks named per slice §7.2 |
| M6 decision-17 dependency | D9; Q18/Q23 blocked-on-ruling in slice text |
| M7 stale grounding | §7.1 re-verify at pull; Q5; grounding SHA in body |
| m1 AGENTS count 40/41 | No count asserted; recount Q9 (§1, §4.2) |
| m2 branch citation | `feat/user` + `apps/mobile-app` + `d5c5cdba` everywhere |
| m3 AGENT vs AGENTS | AGENTS.md stated once, used throughout |
| m4 gate vocabulary drift | FIXED/NOT APPLICABLE/DEFERRED-TINY verbatim §7.1 |

### Technical review

| Item | Disposition in this draft |
|---|---|
| B1 sidebar authority before server-driven | §3.1 contract, D4 fixture expiry/no locked items, D18, int tests |
| B2 org identity three truths | §3.2 one truth/surface, header untrusted, state machine, multi-tab |
| B3 org-switch purge leakage | §3.3 key law, switch sequence, race test acceptance |
| B4 mobile session shape not contract | §3.4 session/retry contract + tests, D20 |
| B5 canonical trees disagree | §4 matrix, D17, admin D5, feature naming unified, nav-types home, product generator no db/contracts default |
| B6 cargo-cult server anatomy | §4.3 tiered anatomy + obligations; Q12 read-model proof |
| B7 generator safety | §5.2 traversal/symlink/token contexts/append identity/JSON merge/rollback/concurrency/dirty/schema validation (D21) |
| B8 capture-heavy proof | §3.5 behaviour matrix, RTL semantics, settled marker, D9 capture authority |
| B9 one-home violation, skills sprawl | §5.4 ownership matrix; skills cut to shipped generators, same-slice; Q15/Q16 extend existing `api-hono-routes`/`headless-features`, no second skill |
| B10 gold-plating | §6 capped v1; Q21+ consumer-led D24 |
| M1 operator/org nav semantics | §1 one nav truth per kind, D5 |
| M2 settings bypass | §3.1 layout-only bypass |
| M3 QueryClient defaults | §3.3 per-query-class defaults |
| M4 labels/icons/ordering | D18 message keys, icon registry, sort keys, unknown fallback |
| M5 dynamic tabs | §3.2 max tabs/overflow, hidden deep link, stack reset, restoration |
| M6 i18n/RTL depth | §3.5 plurals, bidi, persisted locale, formatting |
| M7 Expo/identity | D8 stay 54, identity per env, no native dirs/keystore |
| M8 golden theatre | §5.3 split assertions, disposition on update |
| M9 structure-version migration | D22 per-generator version + migration statement |
| M10 Codex cap ships P1 | D15/§7.1 cap escalates, P0/P1 never deferred w/o Khaled waiver |
| M11 placeholder proof | §4 exact scripts, NOT-YET CI count |
| M12 stale books evidence | Q5 re-verification at pinned heads; §1 caveat |
| m1–m7 minors | AGENTS.md; branch pin; counts dropped; typo grep gate §4.4; search/palette later §3.5; tablet D23 phone-only; notifications seam expiry D23 |
| Engine recommendation §5 | D10 custom core proposed, Plop fallback, Hygen rejected, amendment required |

### Final review (F1–F5, M-a–M-g)

| Item | Disposition in this draft |
|---|---|
| F1 Q10/Q11/Q18 double-counted/filed | Header counts 26 Q-issues + 2 pure deltas; Q10/Q11/Q18 marked criteria-only in §7.2/§7.3; §8 step 3 excludes them by number |
| F2 T3 cost undercounted | Q26/Q27 marked T3, Q14 T3, Q13 explicitly non-T3 with reclassification rule; §1 states 22 approvals (23 if Q13 reclassifies) |
| F3 Web shell before contracts | Q10 waits Q2+Q3 ruled (D4 waiver+expiry only exception), Q11 waits Q3; mirrored in §6 |
| F4 Q13 before §5.2 safety | Q13 acceptance incorporates §5.2 refusal/identity/rollback tests by reference |
| F5 Role owners claimed fixed | §7.1 named limit: coordinator assigns named owner/reviewer/ETA at pull; one accountable owner; Appendix B9 line corrected |
| M-a Duplicate skills Q15/Q16 | Extend existing skills in-slice; no `create-hono-route`/`create-feature` |
| M-b Q5 sequencing | §8 step 0 before Delta A/B cite books claims; Q1 body cites Q5 status |
| M-c Q0 vs freeze list | Root AGENTS pointer line dropped from Q0 scope |
| M-d Codex review of bodies | §8 step 5 mechanism: draft-PR exact head or router comment on #129 queue entry |
| M-e "Blocks:" semantics | Renamed "Blocked on:" uniformly in §7.2; transitive ruling deps stated in §7.1 |
| M-f §5.1 exact-looking defaults | Message-key/token/reserved-name formats scoped to D13 (proposed, not standing law) |
| M-g Missing expiry | §7.1 consumer-expiry rule for Q20–Q23/Q27 + per-slice mentions |

## Appendix B — TAKE / FIX / ABANDON / NEW summary

TAKE: org route concept, server-sidebar concept (contract §3.1),
web-ui blocks composition, typed operator nav (if D5), module
obligations, route-registry generation, feature anatomy, mobile
route-group/header/tab concept, spec-first generation.
FIX: platform guard/root kept, org identity/purge/session
contracts, tiered anatomy, generator safety, behaviour proof,
one-home docs/skills, capped sequencing, queue mechanics.
ABANDON: tree/app copying, POS/billing generic frame, Proxy
deps, `Dummy*`, camelCase mounts, split token keys, local ui
forks, placeholder scripts, interactive prompts, twelve-
generator/nine-skill up-front catalogue, bespoke Codex
dispositions, static nav as contract, Expo-web captures.
NEW (named divergences, owner-ruled via §2): structure docs,
generator core, canonical matrix, contracts Q2–Q4, skills with
shipped generators, workout regeneration proof.
