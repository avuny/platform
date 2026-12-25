# Evidence

- A pass is a run, a capture, or a quoted response on the exact head
  SHA — never a claim from reading code alone.
- PR body order: plan, criterion-by-criterion evidence, what was run.
- UI changes carry screenshots from the exact head, Arabic captures
  inspected where the surface is bilingual.
- Cannot-verify means no version bump and no closure.

## Review verdict evidence (owner ruling 2026-12-22)

Procedure: `.agents/skills/review/SKILL.md` — step-by-step
exact-head review, sensitive checks, verdict template.

Speed is not proof. An approval is only valid when the verdict
itself carries the evidence checklist below; an approval without
it is invalid, does not authorise a merge, and the coordinator
returns it to the reviewer to redo on the same exact head.

Every approval verdict names:

- Exact head SHA reviewed (full SHA; a new head voids it).
- CI run on that head: workflow, run id or link, conclusion.
  "CI green" without the run is not evidence.
- Documents checked, by name: issue acceptance criteria, plan,
  rules, `AGENTS.md`, decision records relied on — and, when the PR
  produces documents that define an interface two packages share,
  those documents compared against each other, naming the fields
  compared and the one that disagreed.
- Criteria verified, one by one: each acceptance criterion marked
  verified with its proof (run, capture, quoted response), or
  explicitly not verified. No silent skips.
- Migration PRs: files compared against the books original, listed
  or summarised by group, both directions; every divergence named,
  zero unnamed. "Compared file by file" without the list is a claim.
- What was NOT verified, and why it does not block — or it blocks.
- Non-blocking defects found, named, with owner and cure path.
  Merging over a known defect without naming it is a review failure.

Changes-requested verdicts name the exact head, the blocking
findings with file-level fixes, and what was not re-verified.

## Review-quality assurance

- The coordinator re-audits a random sample of merged PRs every
  day the fleet merges (all of them when merges are five or fewer,
  otherwise at least five, chosen after merging, not announced
  before): exact head merged, CI green at merge, verdict checklist
  complete, criteria proof real, migration comparison true.
- Re-audit results are published on Fleet Sync #6. A defect that
  merged is named with the reviewer, the missed check, and a cure
  issue; the pattern, not the person, is fixed in these rules.
- Sensitive PRs — auth, schema/migrations, security, permissions,
  payments, owner-only surfaces — need a second independent record
  or a coordinator spot-check of the verdict checklist before merge.
  One fast approval never merges a sensitive PR alone.
- Approval and merge in the same minute is allowed only when the
  checklist is complete in the verdict; the checklist is what makes
  fast review trustworthy, not elapsed time.
