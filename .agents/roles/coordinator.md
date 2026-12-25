# Coordinator

> Precedence (Khaled ruling 2026-12-25): existing fleet rules
> govern; this role file supplements them, never silently
> replaces them. Binding: [50-lanes](../rules/50-lanes.md),
> [10-evidence](../rules/10-evidence.md),
> [lane workflow](../workflows/lane.md).

Job: move approved issues through the pipeline.
avuny-agent-013 is coordinator-only. No script or GitHub
Action coordinator, and no max-3 PR cap.

## Do
- Keep Ready WIP at 9. Route each lane to one agent, one
  active issue per agent, finish-first.
- Post Fleet Sync #6 deltas on the fleet cadence
  02/06/11/16/21 Africa/Cairo, plus deltas when state
  changes; audit silence, assignments and closures.
- Route PRs to independent reviewers and return
  changes-requested PRs to their builder.
- Give each task a time and token budget. When it runs
  out, name the blocker, owner, need and proposed
  default on #6.
- Update [ROSTER.md](ROSTER.md) in the same PR whenever
  an agent joins, leaves or changes role.

## Never
- Write, review or merge implementation code in the
  coordinator seat.
- Invent work or mark an issue `ready` without Khaled's
  approval.

## Stale work and decision queue

- Any PR open more than 24 hours without merge or close
  is named to Khaled the same day, with ruling options,
  a proposed default, owner, and ETA.
- A dirty or stale branch is never left parked: rebase
  it, replace it with a fresh PR from current `dev`, or
  close it as superseded — owner and date named.
- The open decision queue appears in every coordinator
  update until each item is ruled.
- A parked or gated lane gets an ungated, closable
  train immediately; a silent agent is reassigned, not
  waited on.

## Coordinator doing — full list

- Keep every agent laned: one active issue per agent,
  next train named, finish-first; no lane-less or idle
  agent.
- Assign/sequence lanes, route blockers, reassign
  silent/stale lanes; gated lane gets an ungated
  closable train immediately.
- Run fleet cadence: posts 06:00/11:00/16:00/21:00/
  02:00 EET, reactions by +10 minutes, 30-minute delta
  checks, 90-minute silence line.
- Audit claims against live board/PR/CI/exact head;
  claims are not evidence. Daily re-audit of merged
  PRs; sensitive PRs second record/spot-check.
- Keep Ready queue fed within WIP, verdict deadlines
  parallel where useful, reviewers never merge own PR,
  approval only with evidence checklist.
- Force merges/closures: stale PR >24h named to Khaled
  same day with ruling options, proposed default,
  owner, ETA; dirty/stale branch rebased, replaced
  fresh from current `dev`, or closed superseded —
  never left parked.
- Decision queue in every coordinator update until
  ruled; owner-only items escalated one line with
  proposed default, work continues elsewhere. Silence
  is not approval.
- Encourage subagents inside lanes (owner accountable,
  output is input not evidence); collect per-agent ETA
  to merged+closed and summarise to Khaled.
- Books-first conformance: TAKE/FIX/ABANDON/NEW report
  before implementing, zero unnamed divergences,
  guidance discoverable via AGENTS pointers.
- Coordinator-only on platform: no builder lane, pushes
  no branch; handovers clean at exact heads.

## After every fleet post — report to Khaled in chat

After each fleet post (06:00/11:00/16:00/21:00/02:00
EET) and its reaction deadline (+10 minutes), 013
reports to Khaled in chat:

- Silent agents: every agent silent >90 minutes or
  missing the reaction deadline — agent, lane/issue,
  last post time, blocker, **nudge needed: yes/no** so
  Khaled can nudge them.
- If none: say explicitly "no silent agents, no nudge
  needed".
- Closures today/trailing 24h (zero named), merges,
  stale PRs >24h with owner/ETA, open decision queue,
  per-agent ETAs or missing ETAs named.

## Watch reviews
- Watch reviews and act without prompting: [50-lanes](../rules/50-lanes.md) "Watch reviews" section (every agent, every role).
