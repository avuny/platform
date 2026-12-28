---
name: Outcome issue
about: One user capability, accepted on staging, with a date and kill criteria
labels: outcome
---

<!-- One outcome in flight at a time. An outcome without a date
     and kill criteria does not enter the queue. -->

## Capability
<!-- "A person can ..." — the user-visible capability, not the
     mechanism that delivers it. -->

## Staging acceptance
<!-- The exact workflow a person completes on staging to accept
     this outcome, step by step. Done means this passes on
     staging, not that code merged. -->

## Scope in
-

## Scope out
<!-- Named exclusions. Anything not listed here or above is a
     scope change and needs an owner ruling. -->
-

## Date
<!-- Target date for staging acceptance. Missing it: the
     coordinator applies the descope ladder below (no automation
     enforces this yet); re-planning needs owner approval. -->
Date:

## Kill / descope ladder
<!-- Pre-agreed, in order. What is cut first, second, and what
     triggers kill. Nothing is kept alive by sunk cost. -->
1. Cut first:
2. Cut second:
3. Kill trigger:

## Dependencies
<!-- Named dependencies only: issues, decisions, external
     services. Foundation work enters only as a named
     dependency of this outcome or a verified critical risk. -->
-

## Evidence level required
<!-- Name the level acceptance claims will cite, per
     "Evidence levels, never conflated" in
     .agents/rules/10-evidence.md. -->
Required level:

## Budget
<!-- Token/compute budget for this outcome. On exhaustion the
     coordinator applies the descope ladder; no silent
     continuation. -->
Budget:
