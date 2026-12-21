# Boundaries

- Dependency arrows point one way: products -> packages.
- Never product -> product, never package -> product, never surface
  -> another product's surface. Shared need: extract to `packages/`.
- Surfaces of one product communicate through `packages/contracts`.
- Enforced by `packages/lint-config` and CODEOWNERS, not convention.
