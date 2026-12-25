# surfaces/api

API surface (all products): contracts-first via the product's own `products/*/packages/contracts`, idempotent writes, typed refusals over silent fallbacks, no product imports.
Hono OpenAPI like books apps/server (createRoute/OpenAPIHono,
/openapi.json + /docs; rule in .agents/rules/30-boundaries.md).

Inherits root `AGENTS.md` and `.agents/rules/`. Product layers
(`products/*/AGENTS.md`, then the surface folder inside the product)
add specifics; exceptions to this layer are written there with reason.
Auth-adjacent work: read `docs/plans/auth-build-plan.md` and `docs/decisions/D-0004-auth-contracts-subpath.md` first.
