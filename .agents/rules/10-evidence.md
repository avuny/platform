# Evidence

> Additions dated 2026-12-27 approved (decision 16,
> Khaled 2026-12-27 21:23 EET own voice); effective on landing.
> Existing evidence practice governs until this lands;
> staging items bind only once staging exists. Sibling
> parts effective when their PR lands (#256, #257 before
> #255, then #258–#264).

- A pass is a run, a capture, or a quoted response on the exact head
  SHA — never a claim from reading code alone.
- PR body order: plan, criterion-by-criterion evidence, what was run.
- UI changes carry screenshots from the exact head, Arabic captures
  inspected where the surface is bilingual.
- Cannot-verify means no version bump and no closure.

## Definition of done (approved decision 16, §8.4)

- Done means a person completes the named workflow on
  staging and the evidence is recorded. Merge is not done;
  a merged PR is inventory until its capability is usable
  and accepted on staging (`05-outcome.md`).
- Each outcome declares its required evidence level at
  intake; claims cite the level actually achieved.

## Evidence levels, never conflated (approved decision 16, §8.4)

- Unit/integration proof: tests pass on the exact head.
- Persisted E2E proof: real app against a migrated database.
- Capture proof: exact-head UI in the required locale,
  theme and device.
- Staging proof: deployed to staging on real services and
  completed by a human.
- Production proof: live in production. Owner-only to reach
  (`20-owner-only.md`).
- A lower level never substitutes for a higher claim, and
  advisory reporters gate nothing and are labelled advisory.

## Risk tiers (approved pointer, decision 16, §8.1)

- Review depth is risk-tiered, not uniform: T0 docs and
  generated files, T1 ordinary code, T2 auth, schema,
  money, tenancy, deploy config and secrets handling,
  T3 gate, rule and charter changes (owner approval).
- The tier table and merge gate live in the review skill,
  the sole binding home; this rule only points there.
  Interim: until #260 lands the tier table in the skill,
  the skill's dual-record gate governs every PR.
  Author never reviews or merges own work at any tier.

- Review (checklist, invalid-approval rule, verdict template,
  merge gate, external advisory, escaped-defect audit):
  [review skill](../skills/review/SKILL.md) — sole binding home.
