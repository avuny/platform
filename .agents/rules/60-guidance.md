# Guidance files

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
