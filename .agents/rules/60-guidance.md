# Guidance files

> Additions dated 2026-12-27 approved (decision 16,
> Khaled 2026-12-27 21:23 EET own voice); effective on landing.
> Existing practice governs until this lands; sibling
> parts effective when their PR lands (#256, #257 before
> #255, then #258–#264).

- `AGENTS.md` files are short summaries plus pointers; content lives
  once in rules, skills, workflows, or docs. Link, never copy.
- Layering: root -> surface -> product -> surface-in-product/package.
  Nearest wins; an exception states the general rule and its reason.
- Budgets (merge-blocking `guidance-check`): root <=60 lines,
  product/surface <=100, package <=80, rule <=120,
  role <=120, `docs/memory/` file <=120.
- No CLAUDE.md anywhere. Enforceable rules move to lint/CI/gate.
- Repo memory (`docs/memory/`) holds pointers and dated
  snapshots only; rules/decisions keep their own homes.

## One home (approved decision 16, §9.5)

- Rules state what, decisions record why, specs define
  behaviour, plans sequence work. Link, never copy.
- A fact restated in a second file will drift; the second
  file points to the first by name instead. Outcome and
  state rules (`05-outcome.md`, `55-state.md`) follow this:
  they state the rule once and point, never restate plans.

## Anti-over-engineering test (approved decision 16, §2.4)

Every mechanism, rule, seat and automation answers four
questions in writing before adoption:

1. What is the simplest thing that works at current scale?
2. What measurable trigger justifies the next complexity?
3. What existing mechanism does it delete or replace?
4. Which of delivery, conflict, coordination or DX does it
   serve, and how will we know?

A mechanism that cannot answer is not adopted. A mechanism
whose trigger has not fired is parked, however elegant.

## Quarterly rule review (approved decision 16, §13.4)

- Quarterly, or every three outcomes, every rule and
  automation re-passes the anti-over-engineering test with
  metrics from structured state (`55-state.md`).
- Failing mechanisms are deleted in the same change that
  reports them. Complexity is removed by default; rules
  only grow by evidence.
- The coordinator owns the review cadence and surfaces it
  in the digest; deleting a rule is a T3 change needing
  owner approval (`10-evidence.md`, `20-owner-only.md`).
- Technical writing: [docs/standards/technical-writing.md](../../docs/standards/technical-writing.md) is the single home; its binding interpretations live in [technical-writing-amendments.md](../../docs/standards/technical-writing-amendments.md); link only, never copy.
