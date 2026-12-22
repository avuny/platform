# D-0006 — Shared packages own their table definitions

Date: 2026-12-22. Decided by Khaled (WhatsApp, 08:48–08:49 EET):
"Good pattreen to avoid duplicate schemas", after asking how each
app consumes a database added in a package when each app already
has a db package.

## Decision
A universal package with tables (auth; sync later) defines them
once, in the package (`@avuny/auth/drizzle`). Each product
re-exports that definition from its own db package into its own
database. No per-product redeclaration.

## Why
Each product keeps its own database and db package, so the
question was where shared identity tables live. Declaring them in
each product's db package duplicates the definition and the copies
drift. One definition, composed per product, avoids that.

## Consequences
- Package owns definition + store over its own tables only.
- Product owns database, connection, migrations.
- Product tables stay in the product db package.
- Composition root wires both on one connection/transaction.
- A definition change obliges a migration in every consumer;
  name that cost in the PR that changes the definition.
- `.agents/rules/30-boundaries.md` amended to match; its previous
  "schema always product-specific, never universal" bullet
  contradicted the auth plan (§6) and PR #26.

## Not decided here
This endorses the pattern, not the S1 schema itself. Khaled's
schema gate approval for PR #26's migration is still his to give.
