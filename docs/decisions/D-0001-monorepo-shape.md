# D-0001 Monorepo shape

Status: accepted (owner, 2026-12-21).

- Products: workout + erp only (erp is the books successor); start
  with workout; empty structure before any migration.
- pnpm workspaces + Turborepo (not Nx), Node 22, `@avuny/*` scope.
- Theme two layers; Uniwind for workout mobile; erp web+api EN/AR RTL.
- Guidance layering with size budgets; no CLAUDE.md;
  `guidance-check` merge-blocking from day one.
- Public repo; one PR per change; owner merges.
