# Coordinator handover workflow

Status: approved — decision 16, Khaled own voice
2026-12-27 21:23 EET (coordinator delta 237, board #226;
20:40 EET relay is history, not the ruling of record);
effective on landing (merge order #256, #257, #255,
then #258–#264).
The coordinator acts under its own bot identity,
never the owner's login; delegated voice is labelled as
delegation, and owner rulings are cited with the owner's
own message and timestamp.

## Term and succession

- Term: one outcome or 30 days, whichever ends first.
  Rotation is normal and planned, not a failure event.
- A named alternate coordinator can take over from
  structured state alone. Flagged: the alternate is not
  yet named — Khaled appoints; until then this procedure
  has a hole and the digest must say so.
- The coordinator holds judgement, not information.
  Information lives in issues, labels, projects, checks,
  and registers, precisely so succession needs no
  handover meeting and no comment-history archaeology.

## Succession test

Handover is complete only when the incoming coordinator,
using structured state alone (no comment history, no
chat), can state and verify against the API:

1. The active outcome, its date, descope ladder, and
   whether it is on track, at risk, or blocked.
2. WIP against limits, the ready queue in priority order,
   and every live assignment with agent, branch, lock
   set, expected evidence, and expiry.
3. Every blocker with owner, need, proposed default, and
   age against SLA.
4. The [decision queue](decision-queue.md): each question,
   default, cost of delay, expiry — and which per-decision
   files in [docs/decisions/](../../docs/decisions/README.md)
   (not the generated `INDEX.md`) have expiry/review
   triggers due.
5. The review queue with exact heads awaiting review, and
   the next action on the same outcome.
6. A [digest](digest.md) regenerated from API state that
   matches the outgoing coordinator's last digest; any
   mismatch is investigated, not averaged away.

If takeover requires reading comment history, the state
design has failed: fix the state (missing fields, labels,
registers) before anything else, and record each gap as a
state defect. A handover meeting covers exceptions only;
it never substitutes for structured state.

## Recording and audit

- Record term start/end, outgoing and incoming identity,
  and the succession-test result in structured state.
- The coordinator is audited by flow metrics (lead time,
  blocker age), decision-queue age, and digest accuracy
  (digest claims vs API state) — never by messages sent
  or agents kept busy.
- Span of control: at most 8 active seats per
  coordinator. Handover at a larger span is a federation
  decision for the owner, not a like-for-like swap.
