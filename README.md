# avuny/platform

One monorepo for Avuny products. Empty structure first: no application
code and no migration of existing repositories in this scaffold.

## Products
- `products/workout/` — mobile (Uniwind), web, admin, api. First product.
- `products/erp/` — web, admin, api. Successor identity of books.
  English/Arabic RTL from the first design step; no mobile surface yet.

## Packages: universal vs product-specific
Universal packages (more than one product) live at root:
`packages/{sync,ui-tokens,ui,contracts,auth,lint-config,tsconfig}` —
each single-owner, consumed via `workspace:*`, never copied per product.
Product-specific packages live inside their product:
`products/workout/packages/{contracts,db,domain}` and
`products/erp/packages/{contracts,db}`. A package starts
product-specific; promotion to root is earned at the second need.
Database schema is never universal. Full rule:
`.agents/rules/30-boundaries.md`.

## Guidance layers
Start at `AGENTS.md` (pointers only), then the nearest surface/product/
package `AGENTS.md`. Rules live once in `.agents/rules/`; procedures in
`.agents/skills/`; agent operating procedures in `.agents/workflows/`;
enforcement in `.github/workflows/` and lint. Nearest file wins; any
exception to a general rule is written explicitly with its reason.

## Tooling
pnpm workspaces + Turborepo (not Nx), Node 22. CI runs affected
lint/typecheck/test plus merge-blocking `guidance-check`.

## Theme
Two layers: `packages/ui` holds components and role names, no values.
Each app injects values in its own `global.css`; runtime user themes
swap CSS variable values only. User-selectable themes must pass AA
contrast validation before being offered.
