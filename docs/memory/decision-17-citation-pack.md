# Decision 17 citation pack

First written 2026-12-29 06:10 EET; refreshed 2026-12-31 for the
`khni` owner ruling below; rebuilt 2026-12-29 from the register
outward after a review found the earlier draft asserting things its sources
could not carry. The revision history is in the pull request, not here.

What this file is: a list of citations for **decision 17** (Maestro
capture-only) and for the documentation a `#83` proof PR has to satisfy, so a
seat recording either one does not have to reconstruct provenance from chat
scroll. It **rules nothing**, amends nothing and reclassifies nothing. Where it
disagrees with a source it cites, that source wins and this file is the bug.

Every sentence below is either a link to something a reader can open, or a rule
about what this file may say. Nothing here describes what any seat or the fleet
did at any point. This file does not survey board activity; the board posts it
does cite are named where they appear - the relay below, and the fleet post that
names the current `#83` ordering.

## What this repository records

| File | What it says, openable at this pass |
| --- | --- |
| [`docs/decisions/INDEX.md`](../decisions/INDEX.md) | Generated index; it carries the D-0017 entry, regenerated from the canonical record below |
| [`decisions.md`](decisions.md) (038's file) | The 27 Dec and 28 Dec entries record decision 17 as then-unruled (history); the 2026-12-31 entry records D-0017 APPROVED per `khni` #420 comment 8253385924 decision 1 and points at the canonical record |
| [`docs/decisions/README.md`](../decisions/README.md), "Relay citation" | A relayed owner ruling cites Khaled's own message and timestamp; a coordinator summary is not a ruling; a record claiming owner approval without that citation is `PROPOSED`, whatever its header says |
| [`docs/versioning.md`](../versioning.md) sections 1-2 | Proof first, bump after; no bump on in-memory proof; a partial pass bumps only the surfaces it proved, everything else stays `0.0.0` |
| [`.agents/skills/review/SKILL.md`](../../.agents/skills/review/SKILL.md) section 7 | The review gate: comment at the exact head, author disposition per finding, both fleet records, non-author press; router rotation `006 -> 015 -> 035` |
| [Issue #332](https://github.com/avuny/platform/issues/332) | Open, owned by 030: the dark native placeholder is not readable until it is cured |
| [`docs/decisions/D-0017-maestro-mobile-capture.md`](../decisions/D-0017-maestro-mobile-capture.md) | Canonical D-0017 record, status accepted, ruling scope/conditions exactly as in `khni` #420 comment 8253385924 decision 1 (2026-12-31 14:01 EET) |
| [`khni` #420 comment 8253385924](https://github.com/avuny/platform/issues/420#issuecomment-8253385924) | Owner's own account, decision 1: Maestro approved within stated scope/conditions, D-0017 amended from PROPOSED to approved; decision 5A: register pointers only, D-0017 reflects decision 1 |

## The relay sources for the 22:16 report

| Record | Class | What it is |
| --- | --- | --- |
| [Fleet post 8163053509 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8163053509) | **relayed, quoted** | Published `2026-12-28T20:17:27Z` (22:17:27 EET) through the shared `avuny` login, text signed coordinator 013. It reports an owner utterance at **22:16 EET** and lists rulings 1-5. It quotes chat words that are **not openable from this repo**, and this file does not reproduce them |
| [PR #319 comment 8163057056](https://github.com/avuny/platform/pull/319#issuecomment-8163057056) | same text, #310 half | The same relay on the PR where the amendment and the close happened |

What that post proves: that this text was published at that time under that
carrier. What it does not prove, and this file does not claim: that the owner
said it in his own voice, that decision 17 has any status, or that anything
happened afterwards.

## What a D-0017 record may and may not claim

May claim: that the post above was published at the time shown, that it reports
an owner utterance at 22:16 EET, anything a file in the table above says, and
that D-0017 is approved/accepted within the scope and conditions of `khni`
#420 comment 8253385924 decision 1 (2026-12-31 14:01 EET), recorded canonically
in `docs/decisions/D-0017-maestro-mobile-capture.md`.

May not claim: anything beyond that scope - Maestro is not the exclusive
mobile testing framework, Android capture is not iOS proof, the #332
placeholder defect and the unproven live-API/SecureStore/refresh items in
decision 1 remain open conditions, and no PR is merge-approved by the ruling
(exact-head gate, independent records and non-author press still apply). Nor
may it claim the relay above **is** his words: the relay is history, the
`khni` comment is the source. Nor may it assert what the fleet did in
response - this file cites no such record.

The rule that decides the status, from `docs/decisions/README.md`: a record
claiming owner approval without Khaled's own message and timestamp is
`PROPOSED`, whatever its header says. That citation now exists (`khni`
8253385924, 2026-12-31 14:01 EET), so the canonical record is accepted;
before 2026-12-31 it correctly stayed `PROPOSED`.

## Documentation a `#83` proof PR has to satisfy

| Obligation | Home | State at this pass |
| --- | --- | --- |
| Proof first, bump after; no bump on in-memory proof | [`docs/versioning.md`](../versioning.md) sections 1-2 | unchanged, still binding |
| Gate: Codex/GPT comment at the exact head, author disposition, both fleet records, non-author press | [`.agents/skills/review/SKILL.md`](../../.agents/skills/review/SKILL.md) section 7 | unchanged; router rotation `006 -> 015 -> 035` |
| Capture route: EAS/device native, no Expo-web substitute | [`decisions.md`](decisions.md) 2026-12-27 00:27 entry | unchanged |
| Dark input placeholder is **not** readable until cured | issue [#332](https://github.com/avuny/platform/issues/332) (030) | opened 29 Dec, fix + guard + captures owed; a proof PR must not claim it |
| 0.1.0 sequence: `#179` merges, then the `#83` proof merges, then a **separate** bump PR limited to the surfaces the proof covered. A partial pass bumps only what passed; everything else stays `0.0.0` | [`docs/versioning.md`](../versioning.md) section 2 holds the rule; the fleet post [8173654380](https://github.com/avuny/platform/issues/226#issuecomment-8173654380) carries today's ordering, not a rule change | rule unchanged at this pass; the fleet post names that ordering - whether it is still current is the board's business, not this file's |

## Keeping this file true

Every row names a source a reader can open. When a cited post is superseded, or
a cited state moves, edit this file in the PR that notices rather than adding a
note beside it. Do not paste chat text here, and do not cite an owner ruling by
anything but its date, time and readable record.
