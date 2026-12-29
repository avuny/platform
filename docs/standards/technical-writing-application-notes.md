# Technical writing: application notes

The standard has one home: [`technical-writing.md`](technical-writing.md), the
file Khaled supplied and this repository landed byte-for-byte (473 lines, 22,753
bytes, sha256
`f8c82a9c98a926310ecdf2980aabc4ee5eeec12844e4acd39c9111197e733837`).
**These are notes on applying it, not the standard, and not a second home.** If
the two ever seem to disagree, the standard wins and these notes are the bug.

They exist for one reason: the standard is landed verbatim and cannot carry the
fleet's own decisions about how to apply it, so those decisions would otherwise
live only in a pull request description that no reader following the pointers
would ever open. What is here is how the fleet applies the standard, and where
the exceptions that bind it sit. Two sources produced them: coordinator review
of the supplied file on 2026-12-29 (issue #347), and the token-neutral
amendment carried in [comment 8193322272 on
#347](https://github.com/avuny/platform/issues/347#issuecomment-8193322272).
Where a later owner instruction disagrees with a note here, the instruction
wins and the note is corrected.

## 1. Structured fields are exempt from prose rules

Status tables, identifiers, commit SHAs and the fleet reaction-shape fields stay
compact. The explanatory prose around them does not.

## 2. Two checklist depths

Documents, issues, pull request descriptions and specifications get the full
readability and agent-compatibility checklist. Board reactions get the short
check: complete sentences, explicit status, exact identifiers.

## 3. Canonical workflow states win

Where the standard's status list conflicts with a canonical workflow state, the
workflow state governs. The standard already defers on this; this note records
that the repository does too.

## 4. Product UI strings are out of scope

User-facing strings and translations follow the message-key and i18n rules, not
the standard.

## 5. Token-neutral application

Applying the standard must not make agents spend noticeably more tokens.

- Replace, do not add. A concise complete sentence takes the place of shorthand
  at similar length. "Merge waits for Khaled's approval" replaces "press held"
  because it names actor, action and blocker, not because it explains more.
- The checklist stays internal. Complete it before submitting; do not post it,
  do
  not repeat it in a pull request body, do not quote the standard back.
- Caps: board reaction prose is at most three sentences and sixty words outside
  the structured fields; a pull request body carries its required sections only.
- The review record is not a reaction. An inline review comment carries verdict,
  evidence and required cure only, but the section 8 record that the review
skill
  requires stays whole: documents checked by name, runs, criteria, not-verified
  list and all. Nothing here trims it, and a reviewer who posts only the short
  verdict has not made a record.
- Pointers stay one line per file. Read the standard once when starting a task
  that needs it; do not reread it for each board reaction.

## 6. Reviewers enforce the caps

The dual reviewers reject verbosity, posted checklists and copied standard text
with the same force they apply to unclear shorthand.
