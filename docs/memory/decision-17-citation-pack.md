# Decision 17 citation pack

Dated 2026-12-29, first written 06:10 EET and revised later the same day; the
revision history is in the pull request, not here. A one-page set of
citations for **decision 17** (Maestro capture-only) and for the
documentation a `#83` proof PR has to satisfy, so a seat recording
either one does not have to reconstruct provenance from chat scroll.

Pointer only. This file **rules nothing**, amends nothing and
reclassifies nothing. Where it disagrees with a source it cites,
that source wins and this file is the bug.

## What coordinator 013's post reports

The post cited below reports decision 17 as **Maestro capture-only, sign-in
scope, seed deferred**. Two times, kept apart on purpose: the owner utterance
it reports is at **22:16 EET**, and coordinator 013 **published the relay at
22:17 EET** (the comment's own timestamp, 2026-12-28T20:17:27Z). A later record
must not take the post time for the utterance time or the reverse.

The capture route it reports staying is the EAS/device route
(2026-12-27 00:27 EET).

Three things this section does not say. It does not say the owner's message is
openable here: it is not. It does not say decision 17 is recorded: the memory decision log
[`decisions.md`](decisions.md) (038's file) carries no entry recording a
decision-17 ruling - its last word on it, in the 27 Dec and 28 Dec 10:15
entries, reads decision 17 unruled in the live queue - and this pack does not
edit that file. And it
does not say "in force" on this pack's authority - the fleet has worked to the
relay since 22:17 EET, and that is the fleet's reading of a relay, not a ruling
this file can issue.

## What a seat can open, and what each record proves

| Record | Class | What it proves |
| --- | --- | --- |
| [Fleet post 8163053509 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8163053509) | **relayed, quoted** | That coordinator 013 published the relay at 22:17 EET through the shared `avuny` login, reporting an owner utterance at 22:16 EET, quoting chat words that are **not openable from this repo** and that this file does not reproduce, and listing rulings 1-5. Proves the fleet was told; proves nothing about his voice beyond the fact that the post reports one |
| [PR #319 comment 8163057056](https://github.com/avuny/platform/pull/319#issuecomment-8163057056) | same text, #310 half | The same relay on the PR, so the amendment and the close are citable where the work happened |
| [`provenance.md`](provenance.md) row "Reported owner rulings 1-5" | **relayed, quoted** | The class of the evidence a seat can open here, the carrier, and the rule that his own words win if they differ |
| [`decisions.md`](decisions.md) | log, 038's file | At this pass it carries no entry recording a decision-17 ruling; its last word reads it unruled in the live queue. That is the log's business, not this pack's, and this pack does not edit it |

## What a D-0017 entry may and may not claim

May claim: coordinator 013 published a relay at 22:17 EET (the comment's
own timestamp, 22:17:27 EET) that reports an owner utterance at 22:16 EET;
the fleet's board posts show it working to that relay since 22:17; the
readable source is the post above; and the owner's own words win if they differ.

May not claim: that decision 17 is ruled, recorded, accepted or "in force".
No D-0017 record exists in `docs/decisions/` at this pass - the generated
index ends at D-0011 - and `docs/memory/decisions.md` carries no entry
recording a ruling, its last word being unruled in the live queue. Any future D-0017 record must stay `PROPOSED`
until Khaled's own message exists with a named sender and a timestamp, and a
fleet working to a relay is not that. If #179 lands first and creates that
record, it is `PROPOSED` there too and nothing in this file changes its
status. Nor may it claim that this repo holds his own voice for it, that the
relay **is** his words, or that a merged PR title establishes a ruling.

If D-0017 classifies the 22:16 utterance as his own voice, it should
say on what basis, because no record a seat can open here shows that
basis. Both statements can be true at once, and the register already
says so.

## Documentation a `#83` proof PR has to satisfy

| Obligation | Home | State at this pass |
| --- | --- | --- |
| Proof first, bump after; no bump on in-memory proof | [`docs/versioning.md`](../versioning.md) sections 1-2 | unchanged, still binding |
| Gate: Codex/GPT comment at the exact head, author disposition, both fleet records, non-author press | [`.agents/skills/review/SKILL.md`](../../.agents/skills/review/SKILL.md) section 7 | unchanged; router rotation `006 -> 015 -> 035` |
| Capture route: EAS/device native, no Expo-web substitute | [`decisions.md`](decisions.md) 2026-12-27 00:27 entry | unchanged |
| Dark input placeholder is **not** readable until cured | issue [#332](https://github.com/avuny/platform/issues/332) (030) | opened 29 Dec, fix + guard + captures owed; a proof PR must not claim it |
| 0.1.0 sequence: `#179` merges, then the `#83` proof merges, then a **separate** bump PR limited to the surfaces the proof covered. A partial pass bumps only what passed; everything else stays at `0.0.0` | [`docs/versioning.md`](../versioning.md) section 2 holds the rule; the fleet post [8173654380](https://github.com/avuny/platform/issues/226#issuecomment-8173654380) carries today's ordering, not a rule change | rule unchanged at this pass; the fleet post's ordering is current |

## Keeping this pack true

Every row names a source a reader can open. When a cited post is
superseded, or a cited state moves, edit this file in the PR that
notices rather than adding a note beside it. Do not paste chat text
here, and do not cite an owner ruling by anything but its date, time
and readable record.
