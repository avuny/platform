# Skill: review a PR (exact-head, evidence-first)

How to review cleanly. The binding rules live in
`.agents/rules/10-evidence.md` and `50-lanes.md`; this skill is
the procedure. A review you cannot show evidence for did not
happen, however fast it was.

## 0. Before opening the diff

1. Re-read Fleet Sync #6 latest comments: queue order, holds,
   coordinator assignments, sensitive flag. A hold stops the
   review; pressing over it is never the reviewer's call.
2. Confirm you are eligible: not the author, not the lane owner,
   sensitive PRs only if you hold the sensitive seat or are the
   named second record.
3. Pin the exact head SHA. Everything below is about that SHA.
   If the head moves mid-review, restart the checklist; the old
   verdict is void.

## 1. Documents first, diff second

Read, and later name in the verdict:

- Issue body + every comment: acceptance criteria, owner rulings.
- Plan/standards the PR claims to implement (`docs/plans/`,
  `docs/frontend-standards.md`, decision records `docs/decisions/`).
- Root + nearest nested `AGENTS.md` for every path touched.
- `.agents/rules/` sections the change touches (boundaries,
  theme, lanes, evidence, owner-only).
- Books original when anything migrated (step 3).

Review the code against the documents, never against the PR
description. The description is a claim; documents are the bar.

## 2. Criteria, one by one

For each acceptance criterion write: verified (proof: run,
capture, quoted response on the exact head) or not verified
(why, and whether it blocks). Check the proof is real:

- Re-run the named tests/build/lint yourself when cheap; quote
  your run, not only the author's.
- CI: open the run on the exact head; record workflow, run id,
  conclusion. Green on an older head proves nothing.
- UI: inspect exact-head captures, Arabic + dark/light where
  bilingual/themed. Missing capture = criterion not verified.
- Cannot-verify on a blocking criterion = changes requested,
  not approval with a note.

## 3. Migration PRs: file by file, both directions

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
- Zero unnamed divergences. One found = changes requested, or
  named in your verdict as non-blocking with cure owner — never
  silently merged over.

## 4. Sensitive checks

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

## 5. Verdict: evidence format

Approval verdict carries the full checklist
(`10-evidence.md`): exact head SHA, CI run id + conclusion,
documents checked by name, criteria one by one, migration files
compared, what was NOT verified, non-blocking defects with
owner/cure. Missing item = invalid approval; coordinator
returns it and the PR does not merge on it.

Changes-requested: exact head, blocking findings with file-level
fixes, what was not re-verified, what cure re-review will check.

Template:

```text
Review: approved — avuny-agent-NNN, reviewer
Exact head: <full SHA>
CI: verify run <id> success on exact head
Documents: issue #N criteria, <plan/rules/decisions named>
Criteria: 1 verified (<proof>); 2 verified (<proof>); ...
Migration: compared <files/groups> vs books <path>;
  divergences: <named list or none>
Runs by me: <commands + results, or none and why>
Not verified: <list, why non-blocking>
Non-blocking: <defects + owner/cure, or none>
Verdict: APPROVE, merging / APPROVE, second record owed
```

## 6. Merge conditions

Merge only when all hold, re-checked minutes before pressing:
valid checklist verdict on current exact head, CI green on that
head, no hold on #6, queue order respected, sensitive second
record present, author is not you. Then merge, post merged +
head + issue-closure owner on #6.

## 7. Anti-rubber-stamp rules

- No approval from the PR description, author summary, or CI
  alone. If you did not open the diff and documents, say so and
  do not approve.
- Batch verdicts are allowed only when each carries its own
  checklist; identical copy-paste verdicts are invalid.
- Fast is fine, empty is not: elapsed time proves nothing either
  way, the checklist is the proof.
- Doubt blocks: name the doubt as a finding instead of approving
  around it. Changes-requested is a good verdict.
- Your verdicts are re-audited: coordinator samples merged PRs
  daily and publishes results on #6; a merged defect is named
  with reviewer and missed check, cure issue opened.
- Reviewing your own cure, your own lane, or under a hold:
  refuse and route to the other reviewer/coordinator.
