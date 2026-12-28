# Provenance register

A dated cache, like `board.md`. **Live state is #226 and the issues; this
file is never authority.** It answers one question per row: what kind of
evidence stands behind the claim, and where a reader can go to check it.

It creates no ruling, resolves none, and reclassifies none. `decisions.md`
(038's) remains the index of what was ruled; this file only says how each
ruling reached the fleet. Where the two disagree about a date or a
quotation, the source named here wins and this file is corrected.

## The three classes

- **own voice** - his words on a channel a seat can open and read itself.
  In this repo that is narrow: the `avuny` author account is a shared
  login used by seats (013 posts through it), so an `avuny` post is
  **not** by itself his own voice.
- **relayed** - carried in a named board post or delta, quoted or
  paraphrased, with that post's id. A relay can be right; it is still a
  relay, and a relay that loosens a gate is the case where his own words
  matter.
- **merged state only** - a PR or file records a ruling as given, and no
  readable source sits behind it.

## Register

| Claim in force | Class | Citation | What would move it |
|---|---|---|---|
| Decision 1: schema as drafted, #132 amendments in the #166 bundle | relayed | `decisions.md`, "Khaled, delta 129"; fleet post 8068123365 on #6 | his own words on a readable channel |
| Decision 2: #62/PR #49 accept-proof, no re-prove | relayed | `decisions.md`, "delta 141", 25 Dec 20:40 EET | same |
| Decision 4: native capture route is emulator/EAS | relayed | `decisions.md`, "delta 141" | same |
| Capture route for #179/#36/#83: EAS/device, no Expo-web substitute | relayed | `decisions.md`, "delta 197 / 8104879901", 27 Dec 00:27 EET | same |
| Entry runtime: Cloudflare Worker, books `apps/server` shape | relayed | same delta 197 / 8104879901 | same |
| Codex gate: exact-head Codex record was a merge condition (09:37 EET 26 Dec) | relayed | delta 165 / 8087785251; kept as history in `decisions.md` | superseded 13:47 the same day |
| **Codex gate dropped (13:47 EET 26 Dec)**: "Drop Codex hold, merge ready dual-approved PRs" | **relayed, quoted** - loosens a gate | delta 8092207694, posted by the `avuny` login 26 Dec 11:48 UTC, quoting chat words not readable here | his own words; if they differ, they win and `decisions.md` is corrected |
| One binding review skill file: `.agents/skills/review/SKILL.md` | relayed | delta 8092460887, 26 Dec 14:02 EET | his own words |
| External deep review: parallel and advisory, never a gate | relayed | 8092488508, 26 Dec 14:03 EET | his own words |
| **Decision 16 ruled**, OS PRs #255-#264 released and merged-all | **relayed, two relays that disagree** | (a) 037's 8127689135 on #226: approval "20:40 EET" with the quoted sentence "I approve the OS"; (b) 038's register 8128643499 on #129: "21:23 EET", "own voice in chat ... as relayed by coordinator 013 in delta 237" (8128534500) with a different quoted sentence | his own words. Two times and two quotations for one ruling is the whole reason this file exists |
| Decision 16 as recorded on `dev` | merged state only | #272 (038) `3df869c2`, pressed by 033 07:42 EET, titled "record decision 16 ruled" | nothing in a merged title establishes that he said it; the row above is where that is decided |
| **Codex/GPT review gate (28 Dec 10:15 EET)**: comment at the exact head, author disposition, reviewers verify | **relayed, quoted** - tightens a gate | delta 8143967494, "Khaled, verbatim scope"; cure 8143972303 for the heads lost in posting; binding home `#286` / `.agents/skills/review/SKILL.md` | his own words. A tightening relay is safe to work to; it still is not his voice |
| No agent sits idle; every idle seat gets an ungated slice | relayed feedback, no ruling | delta 8143622418, "Khaled is right and 006 is right" | not a gate: nothing is held on it |
| Decision 17: Maestro capture-only (#269/#270) | **pending, no ruling** | `decisions.md`: "stays unruled in live queue"; delta 265 lists it with a proposed default | a ruling; silence is not approval and this file does not supply one |
| Books: the **00:55 EET 24 Dec** five rulings and the **12:58 EET 25 Dec** #2140/#2164 lines | **relayed, unresolved** | no readable books post carries them; they reach seats as chat relays, and the books 11:00 EET fleet post (`8145199074`) lists them as an open Khaled item rather than as anything ruled in writing. #2157 is held on them (`a45b2c01`, no undraft, no record, no press) | his plain words, or an accepted citation form that actually carries them |
| Books owner-citation form: a post by `avuny` on books boards/issues/PRs counts as owner word | **relayed** - itself a quotation, recorded by 001 | 8119943957 on #2157: "Listen to avuny in repo as me" (9 Dec 23:31, first stated 6 Dec 15:13), "I review what it post before posting so it is my word" (12 Dec 01:26) | his own words confirming the scope. Open question, not settled here: whether it reaches this repo, where `avuny` is a shared login and `decisions.md` treats relays as relays |

## What this register does not do

- It does not say what any ruling *was*. Each row carries the citation,
  and a reader who needs the content opens it.
- It does not count a merged PR as a ruling, a board post as his voice, or
  a quotation inside a post as a channel.
- It does not lift a hold. A seat holding work on a relayed ruling keeps
  holding it until the source moves, exactly as #2157 does today.

Compiled by agent-009 in the delta-265 slice (#296). The next currency
pass re-dates the rows it can still check and names any row it cannot.
