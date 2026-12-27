# Decision queue workflow

Status: approved — operating system approved by Khaled
(decision 16, 2026-12-27 20:40 EET); effective on landing
(merge order #256, #257 before #255, then #258–#264).
Reserved decisions are owner-only (see
[20-owner-only](../rules/20-owner-only.md)): product scope
and business logic, architecture patterns, statutory and
financial figures, production and `dev → main`, secrets
and external permissions, pricing/billing policy, gate
overrides, kill/descope, coordinator appointment and
charter changes.

## Queue entry

Every reserved decision arrives as one line:

```
<question> — proposed default: <default> — cost of delay: <cost> — expiry: <date/time>
```

- The coordinator recommends a default for every entry;
  an entry without a default, cost of delay, or expiry is
  not ready for the owner.
- The owner answers approve / override / kill.
- Proposed decision SLA, pending Khaled's ruling on exact
  values: 24h for blocking, 72h for non-blocking. Blocker
  age against SLA is flow data, reported in the
  [digest](digest.md) without blame.
- Unanswered past expiry: the proposed default applies
  only where the charter pre-authorises defaults.
  Reserved matters never default by silence, relay, or
  precedent; they stay queued and keep surfacing in the
  digest (see the expiry check in [digest](digest.md)).

## Recording the ruling

- A ruling is recorded in the decision register
  ([docs/decisions/INDEX.md](../../docs/decisions/INDEX.md)):
  question, options, ruling, ruler, date, expiry/review
  trigger, supersedes/superseded-by links.
- Relayed owner rulings cite the owner's own message and
  timestamp; paraphrase is not a ruling.
- Gate overrides are recorded the same way, with reason
  and expiry — never silent.
- Decisions with environmental assumptions (runtime,
  driver, provider) carry review triggers. Flagged
  manual: expired decisions do NOT surface automatically
  yet — no such automation exists. Until it is built and
  verified, the coordinator scans the register by hand in
  the digest expiry check ([digest](digest.md)) and lists
  every expired or trigger-fired decision there.
- One home each: rules state what, decisions record why,
  specs define behaviour, plans sequence work. Link,
  never copy.

## Storage — decision flagged

Undecided, needs Khaled's ruling before automation:
where the queue itself is stored (issue or register file;
a project board conflicts with D-0009, which rejected
assignees + project board as state machine because bots
cannot be assignees). The choice determines how the digest
is generated and how SLA age is measured, so neither may
be built on an invented home. Interim home, until ruled:
one labelled issue per queue entry (`decision-queue`
label), carrying the full one-line fields above in its
body — enumerable from the API by label today, and no
entry may exist only in a comment or chat. The interim
label is a storage placeholder, not the ruled design.
