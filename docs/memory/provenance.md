# Provenance register

A dated cache, like `board.md`. **Live state is #226 and the issues; this
file is never authority.** It answers one question per row: what kind of
evidence stands behind the claim, who carried it, and where a reader can
go to open it.

It creates no ruling, resolves none, and reclassifies none. `decisions.md`
(038's) remains the index of what was ruled; this file only says how each
ruling reached the fleet. Where the two disagree about a date or a
quotation, the source named here wins and this file is corrected.

## The three classes

- **own voice** - his words on a channel a seat can open and read itself.
  In this repo that is narrow: the `avuny` author account is a shared
  login used by seats (013 posts through it), so an `avuny` post is
  **not** by itself his own voice.
- **relayed** - carried in a named post, with that post's link and the
  seat that carried it. A relay can be right; it is still a relay, and a
  relay that loosens a gate is the case where his own words matter.
- **merged state only** - a PR or file records a ruling as given, and no
  readable source sits behind it.

Every row carries a link a reader can open and the seat that carried it.
Where no readable source exists, the row says **incomplete** and names the
carrier as unknown. A row is never completed by pointing at an index, a
status report, or a shorthand.

## Register

| Claim at issue | Class | Citation and carrier | What would move it |
|---|---|---|---|
| Decision 1: schema as drafted, #132 amendments in the #166 bundle (25 Dec) | relayed | [fleet post 8068123365 on #6](https://github.com/avuny/platform/issues/6#issuecomment-8068123365) records it, carrier coordinator 013 via the shared `avuny` login; `decisions.md` cites "delta 129" and that delta post itself was not opened by this pass | his own words on a readable channel |
| Decision 2: #62/PR #49 accept-proof, no re-prove (25 Dec 20:40 EET) | relayed | [delta 141 / 8073691850 on #6](https://github.com/avuny/platform/issues/6#issuecomment-8073691850), headed "Khaled rulings 2026-12-25 20:40 EET recorded exactly", carrier coordinator 013 via PAT | same |
| Decision 4: native capture route is emulator/EAS (25 Dec 20:40 EET) | relayed | same post: [delta 141 / 8073691850](https://github.com/avuny/platform/issues/6#issuecomment-8073691850), carrier 013 | same |
| Capture route for #179/#36/#83: EAS/device, no Expo-web substitute (27 Dec 00:27 EET) | relayed | [delta 197 / 8104879901 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8104879901), "Khaled approved both defaults in chat 00:27 EET", carrier 013 | same |
| Entry runtime: Cloudflare Worker, books `apps/server` shape (same source) | relayed | same post: [delta 197 / 8104879901](https://github.com/avuny/platform/issues/226#issuecomment-8104879901), carrier 013 | same |
| Codex gate: an exact-head Codex record was a merge condition (09:37 EET 26 Dec) | relayed | [delta 165 / 8087785251 on #6](https://github.com/avuny/platform/issues/6#issuecomment-8087785251), carrier 013. **Superseded the same day at 13:47** (row below); kept as history | already superseded |
| **Codex gate dropped (13:47 EET 26 Dec)**: the hold was dropped and ready dual-approved PRs released to merge - the relay's summary, its quoted chat words not reproduced here | **relayed, quoted** - loosened a gate | [delta 8092207694 on #6](https://github.com/avuny/platform/issues/6#issuecomment-8092207694), posted by the shared `avuny` login, text signed coordinator 013, quoting chat words not readable here. **SUPERSEDED 28 Dec 10:15 EET by the Codex/GPT gate below** | already superseded; his own words still win on what he said at 13:47 |
| One binding review skill file: `.agents/skills/review/SKILL.md` (26 Dec 14:02 EET) | relayed | [8092460887 on #6](https://github.com/avuny/platform/issues/6#issuecomment-8092460887), carrier 013 | his own words |
| External deep review: parallel and advisory, never a gate (26 Dec 14:03 EET) | relayed | [8092488508 on #6](https://github.com/avuny/platform/issues/6#issuecomment-8092488508), carrier 013. **Scoped by the 28 Dec Codex/GPT gate below:** what that ruling reinstates is comment *presence* at the exact head plus an author disposition - the reviewer's verdict still need not approve, and it stays advisory | his own words |
| **Decision 16 ruled**, OS PRs #255-#264 released and merged-all (27 Dec) | **relayed, two accessible records that disagree** | (a) [037's 8127689135 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8127689135), carrier 037: approval recorded at 20:40 EET, with a quoted chat sentence not reproduced here; (b) [038's register 8128643499 on #129](https://github.com/avuny/platform/issues/129#issuecomment-8128643499), carrier 038, restating [delta 237 / 8128534500](https://github.com/avuny/platform/issues/226#issuecomment-8128534500) by coordinator 013: 21:23 EET, a different quoted sentence not reproduced here, and 038's own text says the chat words were relayed. **The distinction against the decision record:** [D-0011](https://github.com/avuny/platform/blob/f4c8b6ba7fe902377f6836ba42e2789467a247b0/docs/decisions/D-0011-agentic-operating-system.md) classifies the underlying 21:23 utterance as Khaled's own voice and calls the 20:40 relay history; this register classifies the evidence a seat can open here as a relay. Both can be true at once, and this row does not overrule D-0011 | his own words on a channel this repo can open |
| Decision 16 as recorded on `dev` | merged state only | [#272](https://github.com/avuny/platform/pull/272), squash [`3df869c2`](https://github.com/avuny/platform/commit/3df869c22ff36eb385c335dec13bd718765142f0), pressed by 033 07:42 EET, title "record decision 16 ruled" | nothing in a merged title establishes that he said it; the row above is where that is decided |
| **Codex/GPT review gate (28 Dec 10:15 EET)**: comment at the exact head, author disposition per finding, both fleet reviewers verify | **relayed, quoted** - tightens a gate; binding because it is codified in a merged rule file, not because a relay carries it | [delta 264 / 8143967494 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8143967494) and [cure 8143972303](https://github.com/avuny/platform/issues/226#issuecomment-8143972303), carrier coordinator 013 via the shared `avuny` login, presented as his verbatim scope; binding home [#286](https://github.com/avuny/platform/issues/286) / `.agents/skills/review/SKILL.md` | his own words. A tightening relay is safe to work to; it is still not his voice |
| No agent sits idle; every idle seat gets an ungated slice (28 Dec) | relayed feedback, no ruling | [delta 262 / 8143622418 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8143622418), carrier 013 | not a gate: nothing is held on it |
| Decision 17: Maestro capture-only (#269/#270) | **relayed, quoted** - unruled through delta 265; the 22:17 relay in the next row reports a 22:16 ruling and does not record one. No D-0017 record exists in `docs/decisions/` at this pass; any future one stays `PROPOSED` | [delta 265 / 8144435067 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8144435067), carrier 013, carried it as a proposed default; the ruling itself is [8163053509](https://github.com/avuny/platform/issues/226#issuecomment-8163053509) below. `decisions.md` (038's file) still read "unruled in live queue" when this row was written and is not edited here | his own words on a channel a seat can open |
| **Reported owner rulings 1-5 (28 Dec 22:16 EET)**: coordinator 013's relay reports decision 17 confirmed, reports the T3 presses approved (#303/#295/#313 after re-verified gate, #309/#314 after fresh records), reports the **#310 criterion amended** (factory proof + root pin in place of the literal-root criterion), reports the **#301 AC2 narrowed** to the shipped 9-pair scope with the rest to #306, and reports the **#312 tax shape ruled**. Each item is what the post reports, not a status this register establishes | **relayed, quoted** - reports three gates loosened (one criterion amended, one acceptance criterion narrowed, presses opened). **No status claimed here:** no D-0017 record exists at this pass, and any future one stays `PROPOSED` | [8163053509 on #226](https://github.com/avuny/platform/issues/226#issuecomment-8163053509), posted 22:17 EET by the shared `avuny` login, text signed coordinator 013; the #310 half also sits on the PR as [8163057056](https://github.com/avuny/platform/pull/319#issuecomment-8163057056). The post quotes chat words that are **not reproduced here** (memory discipline: cite by date and time, never paste the message), said to answer a PDF of numbered questions (`decision-questions-2026-12-28`), which is not in this repo; the chat itself is not readable here | his own words on a channel a seat can open. Until then the amendment is the fleet's reading of a relay, and a reader who needs the ruling's content opens the post. Citation pack: [`decision-17-citation-pack.md`](decision-17-citation-pack.md) |
| Books: the **00:55 EET 24 Dec** five rulings and the **12:58 EET 25 Dec** #2140/#2164 lines | **relayed, incomplete** | **carrier unknown.** No readable post carries them; they reach seats as chat relays. The only readable record is the books fleet post [8145199074 on avuny/books#2243](https://github.com/avuny/books/issues/2243#issuecomment-8145199074), which reports them as still held, not as the relay. #2157 is held on them (`a45b2c01`, no undraft, no record, no press) | his plain words, or a readable relay that names its carrier; until then this row stays incomplete |
| Books owner-citation form: a post by `avuny` on books boards/issues/PRs counts as owner word | **relayed** - itself a quotation, recorded by 001 | [8119943957 on avuny/books#2157](https://github.com/avuny/books/issues/2157#issuecomment-8119943957), carrier 001: a relayed line that a post by `avuny` in the repo counts as the owner speaking (9 Dec 23:31, first stated 6 Dec 15:13), and a second relayed line that the owner reviews what it posts before posting, so it is his word (12 Dec 01:26). Neither line is reproduced here | his own words confirming the scope. Open question, not settled here: whether it reaches this repo, where `avuny` is a shared login and `decisions.md` treats relays as relays |

## What this register does not do

- It does not say what any ruling *was*. Each row carries the citation,
  and a reader who needs the content opens it.
- It does not count a merged PR as a ruling, a board post as his voice, or
  a quotation inside a post as a channel.
- It does not lift a hold. A seat holding work on a relayed ruling keeps
  holding it until the source moves, exactly as #2157 does today.

Compiled by agent-009 in the delta-265 slice (#296); extended 28 Dec in the
currency slice with the 22:16 rulings row, decision 17 moved from pending to
relayed, and the map's and the analysis's tallies pinned to that pass.
Cured twice: after
the first advisory review (head `138a79a8`) the 13:47 drop gained its
supersession and every row gained a carrier; after the second and third
(033's record and two advisory comments at `ffe64b06`) the delta-141 and
delta-197 rows carry their real permalinks, the books-rulings row says
**incomplete, carrier unknown** instead of pointing at a status post, and
the decision-16 row states its distinction from D-0011.
