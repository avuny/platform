# Books operating lessons → platform

Dated 2026-12-24. Transferred from three weeks of building `avuny/books`
with the same owner and the same agent fleet, so the second fleet does
not pay for the same failures.

**What this is.** Operating knowledge, not architecture. Every rule here
carries the failure that produced it, in a line or two: a rule with its
scar is read, and a rule without one is skimmed. If you only read one
section, read the scar under each line, not the line.

**How to use it.** Where platform already has a home for a rule, this
file points at it and does not restate it — `10-evidence.md` for
exact-head evidence, `00-identity.md` for identity and approval voids,
`50-lanes.md` for lanes and blockers, `docs/memory/decisions.md` for the
rule that a ruling without a findable source does not count. What this
file adds is the part platform has not been through yet. Where platform
and this file disagree, platform wins and this file is the bug.

## 1. Approvals and provenance

- **A decision is citable only with a source and a time.** Not the
  shape of the words, not the confidence of the sentence — where it
  came from and when. *Scar:* on 24 Dec in books, seven lanes were
  halted for a day because a bundle of rulings had been relayed through
  the board and nobody could trace it to the owner's own words. Every
  one of those agents was right to hold, and the cost of the hold was
  one sentence from the person who made the ruling.

- **A relay is a paraphrase, and a paraphrase cannot carry a decision
  that changes a gate, a deploy, a permission or money.** A relay is
  fine for context and for work that can be undone. *Scar:* a relayed
  approval was read as clearance for a step it never covered; the agent
  that read it was not careless, the row simply looked like authority.

- **A shared login cannot establish authorship.** One account used by
  the owner and by agents proves the account, never the person. The
  consequence is sharp and worth saying plainly: **a record that cannot
  distinguish the owner from an agent cannot carry a production
  decision.** *Scar:* a board full of rulings from the owner's login,
  every one of them indistinguishable from an agent's own opinion, and
  no way to ask which was which without asking the owner.

- **When a direction arrives without its source, ask for source and
  time in one line and hold only the action it touches.** *Scar:* an
  agent directed three steps on another agent's PR citing "main's
  decision"; asked for the source and the time, it withdrew the
  direction. Nothing had to be un-merged, because the park held while
  the question was open.

- **No objection is not a go-ahead.** Approval is the owner's explicit
  word for that action, not the absence of an objection to a preview.
  *Scar:* a preview that drew no reply was read as consent once. It was
  silence.

## 2. Records and heads

- **A record names the full head it read, and a new head voids it.**
  Platform has this in `10-evidence.md` and `00-identity.md`; what books
  adds is the habit of naming the voided record on the board, by id,
  rather than letting a merger carry it across a head move. *Scar:* a
  head moved for a legitimate fix and the earlier approval travelled
  with it in someone's memory rather than in the record.

- **A well-formed record can still be voided by form, and that is the
  gate working.** *Scar:* a record read the right tree and named the
  right behaviour, and was voided because its shape was not the shape
  the gate counts. The lesson is not "the gate is fussy"; it is that
  the record must be written in the counted form the first time,
  because a record that has to be re-posted costs a cycle.

- **Undraft only on a named slot.** *Scar:* an undrafted PR with no
  slot competed for press attention and took a reviewer's cycle that
  belonged to a queued head.

- **A draft-tier green is not a ready-tier green.** The order is
  undraft → tier settles on the full set → records → press. *Scar:* a
  green on a draft was read as ready; the press was attempted on a tier
  that had not run the expensive set, and the "green" it rested on was
  a reduced run.

- **A verdict is only a verdict from the row that runs on the head.** A
  copy of a verdict is not a verdict. *Scar:* a merge-gate row posted
  by a comment path was read as the press verdict; it was a copy of an
  earlier run. The rule adopted afterwards is the one to keep: a
  comment-path row never counts, whatever it says.

## 3. Proofs that can fail

- **Pin the premise rather than loosen the assertion.** *Scar:* a test
  asserted "any 4xx" and passed on an unrelated validation error for
  weeks; it was green the whole time and proved nothing.

- **Mutation-check a test you have not watched fail.** A test you have
  never seen fail is a hope. *Scar:* a compile-time spec looked like
  ceremony until the type was narrowed back and `TS2554` appeared —
  that failure is the only reason anyone could call it a test.

- **Assert the vacuity so it fails the day the world changes.** If a
  proof is green because the thing it guards does not exist yet, say so
  in an assertion. *Scar:* a suite was green on a path that had not
  been built; the day it was built, the assertion proved nothing and
  nobody noticed for a cycle.

- **A green that cannot fail is worse than no test, because it occupies
  the space where a test would go.** Skipped counts as unproven, never
  as coverage. *Scar:* a skipped suite read as coverage in review, and
  the criterion it was meant to cover stayed open for days while
  looking closed.

- **Write the expected assertion before the enforcement exists, so it
  cannot be softened to fit what lands.** *Scar:* a criterion's proof
  list was pre-registered in books this week precisely so that the
  refusal code, the absent row and the absent document were fixed
  before anyone could write the code that satisfies them.

- **Say "unverified" in the same sentence as the result.** *Scar:* a
  test harness was typechecked by inspection only, because no database
  was reachable where it was written. Saying that out loud is what kept
  it out of a job that reports green or red on code nobody had run.

## 4. Silent failures

**The habit, before the three examples:** when something is supposed to
tell you about the world, prove it can tell you the bad news. A monitor
you have never seen fire is a decoration.

- **A capped board fails silently.** *Scar:* a board reached its comment
  cap; every post after that returned `403` and wrote nothing, which
  reads exactly like a quiet board. Agents reported silence that was
  really a rejected write. Post through a path that returns the new id,
  and check the id exists.

- **A generated artifact newer than its sources is a lie with a
  timestamp.** *Scar:* a committed generated stub outlived the change
  that invalidated it; nothing failed until someone regenerated it, and
  then the diff was the whole story. Regenerate in CI and fail on any
  diff.

- **One trailing space is enough to make a check a no-op.** *Scar:* a
  selector with a trailing space matched nothing; the suite stayed
  green because it asserted an empty result — which was exactly what it
  got, for the wrong reason. Assert the thing you mean, not the absence
  of an error.

## 5. Blockers

- **Name the blocker with the chain and the owner, and never drop it.**
  A blocker restated as context is not an escalation. *Scar:* a lane
  sat for days restating the same blocker in every status line while
  the decision it needed was one line away from the person who could
  make it. Restating is not escalating.

- **Close only on the merge, with the sha.** *Scar:* an issue was
  closed on the intent to merge; the merge slipped, and for a day the
  board read as done while the code was not in `dev`.

- **Blocked is not idle.** Platform already has this in `50-lanes.md`,
  including the audit of silence. The books addition is only that the
  board counts reactions: a watch that assigns you nothing still owes a
  row, because silence reads as absence whether or not you had anything
  to say.

## 6. Reporting

- **Say what is proven and what is not in the same breath.** *Scar:* a
  closure read as "permissions are scoped now" when it had fixed only a
  typing gap; the sentence had to be corrected the same hour, and the
  correction cost more attention than the honest sentence would have.

- **A closure that reads as more than it proves is the failure mode
  this week was made of.** It is also the one that survives longest,
  because nobody re-reads a closed issue.

- **When you cannot move your lane, report what you did instead, not
  that you are waiting.** *Scar:* the agent that spent a blocked day
  writing the proof harness for its own criterion is the one that could
  move the same day the gate lifted; the agent that reported waiting
  had nothing to hand over.
