# Skill: review a PR (exact-head, evidence-first)

**Sole binding home for review** (Khaled ruling 2026-12-26
14:02 EET). Everything review-binding lives only in this file:
checklist, invalid-approval rule, merge gate, Codex/GPT gate
and external-advisory disposition, escaped-defect audit,
verdict template.
`.agents/rules/10-evidence.md`, `.agents/rules/50-lanes.md`,
`.agents/roles/reviewer.md`, `.agents/roles/coordinator.md` and
root `AGENTS.md` carry one pointer line each and no copied
review text. A review you cannot show evidence for did not
happen, however fast it was.

## 0. Before opening the diff

1. Interim until structured state exists (`55-state.md`):
   re-read Fleet Sync #226 latest comments: queue order, holds,
   coordinator assignments, sensitive flag. A hold stops the
   review; pressing over it is never the reviewer's call.
2. Confirm you are eligible: not the author, not the lane owner,
   sensitive PRs only if you hold the sensitive seat or are the
   named second record.
3. Pin the exact head SHA. Everything below is about that SHA.
   If the head moves mid-review, restart the checklist; the old
   verdict and both fleet records are void at the new head.

## 1. Cross-document comparison (table, contradictions named)

Review the code against the documents, never against the PR
description. The description is a claim; documents are the bar.
Build the table and name every contradiction in the verdict:

| Source | Claim / requirement | PR at exact head | Match? |
| --- | --- | --- | --- |
| Issue body + comments | acceptance criteria, owner rulings | | |
| Spec / plan / standards claimed (`docs/plans/`, `docs/frontend-standards.md`) | | | |
| Decision records (`docs/decisions/`) | | | |
| Root + nearest nested `AGENTS.md`, `.agents/rules/` touched | boundaries, theme, lanes, evidence, owner-only | | |
| Books original (anything migrated, step 4) | | | |
| Other packages / consumers touched | contracts, exports, peers | | |

Name the documents checked, by name: issue acceptance criteria,
plan, rules, `AGENTS.md`, decision records relied on — and, when
the PR produces documents defining an interface two packages
share, those documents compared against each other, naming the
fields compared and the one that disagreed.

A contradiction with no ruling or decision record behind it is
blocking, or named non-blocking with cure owner — never silently
merged over. Merging over a known defect without naming it is a
review failure.

## 2. Criteria one by one, file/line evidence

For each acceptance criterion write: verified (proof: run,
capture, quoted response on the exact head) or not verified
(why, and whether it blocks). Every finding and every verified
claim carries file/line evidence at the exact head.

- Re-run the named tests/build/lint yourself when cheap; quote
  your run, not only the author's.
- CI: open the run on the exact head; record workflow, run id,
  conclusion. Green on an older head proves nothing.
- UI: inspect exact-head captures, Arabic + dark/light where
  bilingual/themed. Missing capture = criterion not verified.
- Cannot-verify on a blocking criterion = changes requested,
  not approval with a note.
- Explicit not-verified list in every verdict, each item with
  why it does not block. An empty list is stated, not omitted.

## 3. Adversarial failure scenarios

Try to break it, as applicable to the change; name each scenario
tried (or why not applicable) in the verdict:

- Dependency / batch: partial failure mid-batch, retry of the
  whole batch, dependency down or slow, ordering assumptions.
- Identity isolation: cross-tenant / cross-user access, stale or
  swapped identity, permission checked at the wrong layer.
- Idempotency replay: same request twice, replay after success,
  replay after partial commit, duplicate delivery.
- Concurrency: two writers, race on the same row/key, lost
  update, check-then-act without a guard.
- Crash / recovery: crash between write and acknowledgement,
  restart with in-flight state, migration interrupted.
- Stale client: old client against new contract, cached schema
  or catalogue, version skew in either direction.

A scenario that fails is a finding with file/line evidence and
severity; a scenario not tried is named under not-verified.

## 4. Migration PRs: file by file, both directions

- List books files vs platform files. Every books file is
  migrated, abandoned (named, with used-only evidence: zero
  consumers outside the package), or explicitly deferred.
- Compare kept files: byte-identical, or every difference named
  (imports/layout/renames vs behaviour). Behaviour differences
  need a ruling or decision record behind them.
- `package.json` line by line: scripts, exports, deps, pinned
  versions, devDeps. The zod miss was checking scripts existed,
  not that they matched books.
- tsconfigs, eslint, turbo, AGENTS/README shape vs platform
  standard; kebab-case filenames; symbol names unchanged unless
  approved.
- Zero unnamed divergences (see step 1).

## 5. Sensitive and frontend checks

Auth / schema / security / permissions / payments:

- Transactions: security state changes self-commit where the plan
  requires (OTP attempts, refresh-reuse revocation); no proof
  consumed before validation (D-AUTH-05); suspension revokes
  sessions (D-AUTH-08); identifier rules D-AUTH-06/07.
- Books-proven choices kept (PBKDF2 WebCrypto 100k, #1641);
  invention without named approved divergence = blocking.
- Schema: shared-schema pattern (D-0006), migration in every
  consumer named, empty-DB apply proven, race proof on real
  Postgres where concurrency is claimed.
- Secrets never in repo/logs; error codes/keys stable,
  translations in i18n/intl, contracts keys only (D-0004).
- Second independent record or coordinator spot-check before
  merge. One approval never merges sensitive alone.

Frontend:

- Design board / Storybook gate: exact values, tokens as code,
  no raw hex/px/fontSize outside theme files.
- Dark AND light, EN/AR RTL, no Arabic letter-spacing, logical
  CSS only; captures inspected, not just attached.
- Contracts purity: no server imports, no translation catalogues
  in contracts; generated client only, no hand-written API types.
- List state in URL, route guards, error/empty/stale distinct.

## 6. Reviewer subagent angles

Name the angles used, or why none: architecture (boundaries,
cross-document contradictions), security (identity, permissions,
secrets, sensitive paths), tests/proof (criteria evidence, CI,
captures, adversarial scenarios). Subagent output is input, not
evidence: the reviewer verifies and owns every claim in the
verdict. Sensitive or architecture PRs use at least one angle
or name why the exact-head evidence made it unnecessary.

## 7. External reviews: Codex/GPT gate, others advisory

**Codex/GPT review gate (Khaled ruling 2026-12-28
10:10–10:15 EET, board #226 delta 264; codified #286).**
No PR merges before a Codex/GPT review comment at the
exact head. Codex/GPT need not approve; it must add a
review comment, the author must satisfy it with proof,
and the fleet reviewers verify the author met/satisfied
it — unless a finding conflicts with the repo/decisions,
or it is tiny and the refactor does not deserve it; all
reported in the PR. This supersedes the advisory-only
rule below for Codex/GPT (Khaled ruling 2026-12-26
13:47 EET): a missing or stale-head Codex/GPT comment
holds press. Waiver is Khaled only, named PR and head.
No silent bypass, and no external-unavailable stall
without escalation.

- Trigger early, in parallel: the author requests the
  Codex/GPT review at PR open / draft checkpoint, while
  still building — never first at ready. GPT-connected
  authors trigger their own; others request a router
  the same cycle the PR opens. Routers (2026-12-29,
  coordinator delta 293): **006 → 015 → 035**. 011 is
  out of gate duty until it has a trigger, which it
  named plainly it does not have. The router named for
  a head is the **sole** trigger for that head: the
  author's request goes through the board claim and
  nobody else triggers a duplicate. No author routes
  their own PR; router load is named on the board each
  cycle. Router queue/SLA state appears in every
  coordinator delta until all agents are GPT-connected;
  then authors trigger directly and the routers retire.
- Router SLA 60 minutes from request to the Codex/GPT
  comment posted on the PR at the exact head, or a
  named failure. SLA missed: the coordinator reassigns
  to the next router the same cycle and the author
  keeps working; a second miss is named on the board
  with its cause.
- No idle waiting: while the review is pending the
  author continues — cure fleet/CodeRabbit findings,
  tests, next-train prep. Waiting on a router is never
  a status; heartbeat alone is idle.
- Author disposition per finding, in the PR, before
  merge: **FIXED** + proof at the exact head /
  **NOT APPLICABLE** + repo/decision citation /
  **DEFERRED-TINY** + cost>benefit + owner + follow-up
  issue. An undispositioned finding blocks merge.
- Both fleet reviewers verify the disposition against
  the code/decisions before approving; an approval
  without that check is invalid (step 8). Where the
  risk tier (step 9) requires fewer than two records,
  a second non-author verifier is still required for
  the disposition check — the gate does not shrink
  with tier. Existing exact-head records and green CI
  are unchanged.
- A new head needs a delta Codex/GPT review on the new
  head (router re-trigger, same 60-minute SLA); the
  prior disposition carries only for unchanged
  findings, named as carried.
- The Codex/GPT byline is not a fleet identity and its
  review state is not a fleet record; its value is the
  findings, and its presence at the exact head is the
  gate.

Other external reviews (CodeRabbit, Claude and the
like) remain advisory only (Khaled ruling 2026-12-26
13:47 EET; deep-reviewer directive 14:03 EET). They
never count as a fleet record, and a missing,
stale-head or skipped advisory review never holds
press and is never a reason to withhold your own
exact-head record.

- Advisory findings and disposition go on the PR at
  the exact head. Disposition is the owning lane's
  duty: each finding cured, or named with owner and
  cure, or waived by Khaled. An undispositioned
  finding is named in the fleet verdicts.
- Severity decides: a valid P0/P1 is cured before
  merge; a P2 gets a named owner and cure path, or a
  Khaled waiver. Merging over a named P2 with neither
  is a review failure.
- A new head re-triggers advisory review: fresh review
  on sensitive / architecture PRs, delta review on
  ordinary ones.

## 8. Verdict: template and invalid-approval rule

**Invalid approval:** a record missing any checklist element —
exact head, CI run, documents checked by name, cross-document
table, criteria one by one, migration comparison both
directions (migration PRs), adversarial scenarios, file/line
evidence, subagent angles,
not-verified list, Codex/GPT comment link + disposition
check, external disposition, non-blocking defects
with owner/cure — is invalid. The coordinator returns it and
the PR does not merge on it. Batch verdicts are allowed only
when each carries its own checklist; identical copy-paste
verdicts are invalid.

```text
Review: approved — avuny-agent-NNN, reviewer
Exact head: <full SHA>
CI: verify run <id> success on exact head
Documents checked by name: <issue/plan/rules/AGENTS/decisions>
Cross-document: <table rows / contradictions named or none>
Criteria: 1 verified (<proof>); 2 verified (<proof>); ...
Adversarial: <scenarios tried + result, or n/a why>
Migration: compared <files/groups> vs books <path>;
  divergences: <named list or none>
Subagent angles: <architecture/security/tests-proof, or none why>
Runs by me: <commands + results, or none and why>
Not verified: <list, why non-blocking>
Non-blocking: <defects + owner/cure, or none>
Codex/GPT gate: comment <id/link> at exact head;
  disposition verified per finding (FIXED+proof /
  NOT APPLICABLE+citation / DEFERRED-TINY+owner+issue)
External advisory: findings + disposition <id/link> / none,
  never a gate or record
Verdict: APPROVE, merging / APPROVE, second record owed
```

Changes-requested: exact head, blocking findings with file/line
fixes and severity, what was not re-verified, what cure
re-review will check.

## 9. Merge gate

Merge only when all hold, re-checked minutes before pressing:
the exact-head records the PR's risk tier requires (table
below; each record valid under step 8), CI green on that
head, no hold on Fleet Sync #226 (#6 frozen), queue order
respected, sensitive second record present, Codex/GPT comment at
the exact head with author disposition verified by both
fleet reviewers (step 7; or a Khaled waiver naming this
PR/head), external P0/P1 cured and P2 owned/waived
(step 7), `dev` left
staging-releasable (branch state defined in
`docs/quality-gates.md`; the gate lives here), author is
not you — the author never merges their own PR. A new head
voids prior records. Then merge, post merged + head +
issue-closure owner on #226.

### Risk tiers T0–T3 (approved, decision 16)

Approved by Khaled, own voice 2026-12-27 21:23 EET
(decision 16; the 20:40 EET relay is history, not the
ruling of record); effective on landing (OS train
#255–#264 in order). This file is the sole binding home
for review, so the tier table lives here and nowhere
else; other files point here. Exact-head and author rules
above (step 0.3, step 8, this section) apply at every
tier — they are not restated per tier.

| Tier | Change class | Gate |
|---|---|---|
| T0 | Non-normative docs/comments only, in non-sensitive, non-gate paths | CI green, auto-merge eligible (arming rule below) |
| T1 | Ordinary code, tests, UI | CI green + 1 independent exact-head review |
| T2 | Auth, schema/migrations, money, tenancy/isolation, deploy config, secrets handling, dependencies/lockfile | CI green + 2 independent exact-head reviews + negative/mutation evidence (mandatory for guard-wiring per step 12; otherwise named not-verified with why) |
| T3 | Gate/rule/charter changes: `.agents/rules/`, `.agents/skills/`, `.agents/roles/`, `.agents/workflows/`, decision records, `docs/quality-gates.md`, `.github/workflows/**`, `.github/CODEOWNERS`, branch-protection/settings changes | T2 + owner approval |

**Classifier (no self-classification bypass):** classify
every changed path, then the PR takes the **highest** tier
any path earns — mixed PRs are never averaged down. The
author's stated tier is a claim; the reviewer/coordinator
confirms it, and doubt classifies up. Normative docs
(rules, skills, roles, workflows, decisions, gates) are
T3, never T0, however small the edit. Generated files
take the tier of their source/generator and are never T0
on their own. Comment-only edits keep the tier of the
path they sit in (comment in auth = T2). Workflow,
CODEOWNERS and settings changes are T3 because they can
weaken CI or the gate itself. Dependency/lockfile changes
are T2 (supply chain). A path class not named here
defaults to T1, or higher if a reviewer names a sensitive
surface — never T0 by default.

**Auto-merge arming (T0):** eligibility is not exemption.
Only a non-author may arm auto-merge, and only after the
section-9 checks above pass on the exact head (no hold on
#226, queue order, Codex/GPT gate cleared per step 7,
external P0/P1 cured, P2 owned/waived,
staging-releasable). The author arming auto-merge on their
own PR is author-merging in effect and is prohibited at
every tier. No T0 exemption from hold/queue/external
checks exists.

**Conflict, resolved:** T0 auto-merge and the T1 single
record supersede the former dual-records-on-every-PR,
no-auto-merge gate, which now applies only where the table
requires two records (T2/T3). Khaled's approval of the
operating system (decision 16, own voice 2026-12-27
21:23 EET) supersedes D-0009's rejection of risk-tiering
docs to one review ("dual records stay", revisit
2027-01-02 with queue evidence); the table is binding
effective on landing. D-0009's other deferrals stand:
CODEOWNERS-required review (revisit 2027-02-01 or when an
org with teams exists) and merge queue (revisit
2027-01-20). Auto-merge eligibility is approved, but
enabling the auto-merge setting is an owner settings
action for Khaled: this table does not claim the setting
is enabled, and nothing auto-merges in the platform until
Khaled enables it and the enabled state is API-verified.

## 10. Escaped-defect audit and weekly comparison

- Coordinator re-audits a random sample of merged PRs every day
  the fleet merges (all of them when merges are five or fewer,
  otherwise at least five, chosen after merging, not announced
  before): exact head merged, CI green at merge, verdict
  checklist complete, criteria proof real, migration comparison
  true. Results published on Fleet Sync #226. An escaped defect is
  named with the reviewer, the missed check, and a cure issue —
  the pattern, not the person, is fixed; the cure is added as a
  checklist element or example in this same file, nowhere else.
  External findings that fleet review missed become checklist
  examples here.
- Weekly reviewer-vs-external comparison on that week's
  externally reviewed PRs: per PR exact head(s), fleet vs
  external verdicts linked, finding overlap / fleet-only /
  external-only split P0/P1/P2, false positives both sides,
  cure cycles, ready-to-merge time, parallel-vs-delay timing.
  Metrics line on Fleet Sync #226; coordinator reports metrics to
  Khaled in chat. A proven new miss class gets a same-cycle
  enhancement PR amending only this file, each change citing
  the baseline finding(s); no proven miss, no invented edits.
  Measurement only: advisory external review stays
  advisory; the Codex/GPT gate (step 7) is measured,
  not relitigated, by this comparison.

## 11. Anti-rubber-stamp rules

- No approval from the PR description, author summary, or CI
  alone. If you did not open the diff and documents, say so and
  do not approve.
- Fast is fine, empty is not: elapsed time proves nothing either
  way, the checklist is the proof. Approval and merge in the
  same minute is allowed only when the checklist is complete in
  the verdict.
- Doubt blocks: name the doubt as a finding instead of approving
  around it. Changes-requested is a good verdict.
- Reviewing your own cure, your own lane, or under a hold:
  refuse and route to the other reviewer/coordinator.

## 12. Audit-proven miss classes (baseline #210, 2026-12-26)

Baseline: 13 PRs, external-only valid 31/34 (P0 1, P1 13,
P2 17), fleet-only 27, external false positives 0, escaped 2.
Each step below cites its baseline; executing it is part of a
valid approval (step 8) when the PR shape matches.

- **Bypass enumeration (adversarial, 10 misses).** For every
  guard, ban or validator, table every surface that can defeat
  it and probe each row: entry points, env/config overrides
  (#195 `ERP_WEB_E2E_URL`), syntactic forms — literal,
  template, variable, commented-out (#206 dynamic imports,
  #200 commented import), mixed/boundary inputs (#201 English
  copy + Arabic punctuation U+061F), config-semantics
  replacement (flat-config preset replacing root selectors,
  #206). A row unprobed is named not-verified with why.
- **Vocabulary table (cross-document, 8 misses).** When
  documents define a shared interface, compare every registry,
  status, error and lifecycle vocabulary cell by cell across
  all documents, not spot-checks (#180: 11 external-only on an
  approved head). Config/header ruling provenance is checked
  against the board ruling it cites (#198 header conflict).
  Counter-vs-actor pairs must agree on the same inputs (#194).
- **Hostile boundaries (security/concurrency/idempotency, 6).**
  Probe numeric edges (unsafe integer, precision at 2^53,
  fractional counts, caps and resource exhaustion — #194),
  replay after retention expiry (#180 P0 duplicate
  application), and every URL/DB/env surface the guard does
  not check (#195 `TEST_DATABASE_URL`). A cap seen and
  dismissed as caller-side is a blocking finding unless a
  ruling names the caller duty.
- **Row-by-row criteria (criteria, 5).** A criterion covering
  a list is verified row by row with the rows shown; asserting
  it from the summary is an invalid approval (#176 owners
  asserted, falsified). A guard-purpose bypass or an
  incomplete gate statement in a snapshot agents read is
  blocking, never non-blocking/next-pass (#203, #200).
- **Evidence freshness (evidence, 2).** Source pins (commit,
  version) named and re-verified live; PR-body checklist state
  re-checked against live records/CI at verdict time (#198,
  #180 unpinned books commit).
- **Mutation pin (tests/proof).** For guard-wiring PRs, delete
  or disable the wiring call: a test must go red, else the
  wiring is unproven (#195, 29/29 green without the call).
  Probe sets include the boundary case between the two
  passing classes, not only each class alone (#201).
- **Symbol-level migration diff (books-first).** Divergence
  lists are symbol-level, not file-level: omitted and added
  symbols named individually (#194: 5 omitted, 4 added
  unnamed). Consumer run paths enumerated — CI, e2e, fresh-
  clone dev — before export-shape changes approve (#206).
- Technical writing: [docs/standards/technical-writing.md](../../../docs/standards/technical-writing.md) is the single home; its binding interpretations live in [technical-writing-amendments.md](../../../docs/standards/technical-writing-amendments.md); link only, never copy.
