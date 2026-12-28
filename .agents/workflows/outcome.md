# Outcome workflow

Status: approved — decision 16, Khaled own voice
2026-12-27 21:23 EET (coordinator delta 237, board #226;
20:40 EET relay is history, not the ruling of record);
effective on landing (merge order #256, #257, #255,
then #258–#264).
One global product outcome is in flight at a time;
a second starts only when the first is accepted on staging
or formally killed by the owner. Foundation work enters
only as a named dependency of the active outcome or a
verified critical risk.

## 1. Intake

An outcome enters the queue only with every field present:

- User capability statement: "a person can …".
- Staging acceptance test: the named workflow a person
  completes on staging to accept it.
- Scope in / scope out.
- Date.
- Kill/descope criteria and the descope ladder (step 3).
- Dependencies, each named; foundation dependencies state
  their consumer (this outcome).
- Evidence level required (unit/integration, persisted
  E2E, capture, staging, production — never conflated;
  see [10-evidence](../rules/10-evidence.md)).
- Budget: token/compute budget for the outcome (step 5).

An outcome without a date and kill criteria does not
enter the queue. Missing fields are intake defects, fixed
before assignment, not discovered mid-flight.

## 2. Decomposition

The slice lead decomposes the outcome into tasks that are:

- Independently reviewable, single-owner, dependency-ordered.
- Bounded diff: target ≤400 changed lines, hard review
  at 800 (flagged manual: no automated diff-size check
  exists; checked by hand at intake — see
  [lane](lane.md) step 4).
- Sized so a competent agent finishes in one session with
  verifiable evidence; larger work is split, never
  assigned whole.
- Each naming the outcome criterion it closes.

Tasks then flow through the [lane workflow](lane.md):
context bundle, pull assignment, expiry, exact-head review.
One slice lead per outcome; one role per agent per outcome.

## 3. Descope ladder and kill criteria

Agreed at intake, before work starts:

- Cut first: <named scope>. Cut second: <named scope>.
- Kill trigger: <named condition — date, budget, or
  evidence that the capability does not work>.
- Priority when work competes: critical risk
  (security/data) → active outcome critical path → blocker
  removal → everything else (parked).

Missing the date triggers the ladder. Flagged manual:
no automation fires it yet — the coordinator surfaces
the missed date in the digest and the owner rules the
ladder step; re-planning requires owner approval. Kill/descope is a
reserved owner decision via the
[decision queue](decision-queue.md). Nothing is kept
alive by sunk cost.

## 4. Acceptance and demo

- Done means a person completes the named workflow on
  staging and the evidence is recorded at the level
  declared at intake. Merge is not done.
- Weekly demo: the owner personally completes the current
  workflow on staging. Acceptance is a human act, not a
  report; agents supply the staging build and evidence,
  never a substitute verdict.
- Acceptance, kill, or descope is recorded in structured
  state with the owner's ruling cited (own message and
  time). Only then may the next outcome start.
- Flagged dependency: staging does not exist yet (host,
  secrets, environment protection are owner/infra
  decisions). Until it does, no outcome can be accepted —
  record that blocker, do not downgrade "done" to merge.

## 5. Budget

- Every outcome carries a token/compute budget field at
  intake; spend is reported in the [digest](digest.md).
- Parallelism is spent only where the critical path
  justifies it; multi-agent execution costs far more than
  single-agent.
- Budget exhaustion triggers the descope ladder, never
  silent continuation.
- Flagged undecided: the metering source, budget unit,
  and hard-stop mechanism. Token spend is not in the
  GitHub API, so no spend figure may be invented; until
  Khaled rules a source, the budget field records the
  agreed cap and spend is reported as unmetered.
