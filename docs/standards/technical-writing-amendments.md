# Technical writing standard: binding interpretations

The standard itself is [`technical-writing.md`](technical-writing.md). That file is
Khaled's supplied document, landed byte-for-byte: 473 lines, 22,753 bytes, sha256
`f8c82a9c98a926310ecdf2980aabc4ee5eeec12844e4acd39c9111197e733837`. Nothing below
edits it, and nothing below is his wording.

This file holds the fleet's binding interpretations of it, so a reader who follows
any pointer can find the exceptions that apply. Two sources produced them:
coordinator review of the supplied file on 2026-12-29 (issue #347), and the
token-neutral amendment carried in
[#347 comment 8193322272](https://github.com/avuny/platform/issues/347#issuecomment-8193322272).
Where this file and the standard disagree, the standard wins for its own text and
this file wins for how the fleet applies it. Where this file and a later owner
instruction disagree, the owner instruction wins and this file is the bug.

## 1. Structured fields are exempt from prose rules

Status tables, identifiers, commit SHAs and the fleet reaction-shape fields stay
compact. The explanatory prose around them does not.

## 2. Two checklist depths

Documents, issues, pull request descriptions and specifications get the full
readability and agent-compatibility checklist. Board reactions get the short
check: complete sentences, explicit status, exact identifiers.

## 3. Canonical workflow states win

Where the standard's status list conflicts with a canonical workflow state, the
workflow state governs. The standard already defers on this; this clause records
that the repository does too.

## 4. Product UI strings are out of scope

User-facing strings and translations follow the message-key and i18n rules, not
this standard.

## 5. Token-neutral application

Applying the standard must not make agents spend noticeably more tokens.

- Replace, do not add. A concise complete sentence takes the place of shorthand
  at similar length. "Merge waits for Khaled's approval" replaces "press held"
  because it names actor, action and blocker, not because it explains more.
- The checklist stays internal. Complete it before submitting; do not post it, do
  not repeat it in a pull request body, do not quote the standard back.
- Caps: board reaction prose is at most three sentences and sixty words outside
  the structured fields; a pull request body carries its required sections only.
- The review record is not a reaction. An inline review comment carries verdict,
  evidence and required cure only, but the section 8 record that the review skill
  requires stays whole: documents checked by name, runs, criteria, not-verified
  list and all. Nothing here trims it, and a reviewer who posts only the short
  verdict has not made a record.
- Pointers stay one line per file. Read the standard once when starting a task
  that needs it; do not reread it for each board reaction.

## 6. Reviewers enforce the caps

The dual reviewers reject verbosity, posted checklists and copied standard text
with the same force they apply to unclear shorthand.
