# Role contracts

Pure RBAC contracts for the tenancy/RBAC lane (parent issue #57): permission
grammar, catalogue validation and statement evaluation. No schema, no
database and no tenancy import — statements in, decisions out. Product
resources are never hardcoded here; each product injects its own catalogue
through its register module.

## Modules

- `constants.ts` — wildcard, token patterns, resource-id limits and the
  `allow`/`deny` effect set.
- `permission-key.ts` — books grammar `<action>:<resource>` (resource
  kebab-case in the key, snake_case stored). Malformed keys throw; wildcards
  are never valid in a key.
- `catalogue.ts` — the injected per-product permission catalogue shape and
  its validation.
- `validator.ts` — statement validation against an injected catalogue,
  reporting stable problem codes.
- `errors.ts` — stable codes + message keys only. No prose in contracts;
  translations live in i18n/intl. Shipped codes/keys are immutable.
- `schemas.ts` — zod schemas for effects and statements.
- `evaluator.ts` — pure statement evaluation: a matching deny beats any
  allow at any specificity, no match denies, and an empty statement set
  denies everything. Unrecognised effects and empty-string resource ids
  fail closed.

## Semantics worth knowing

- Absent `resourceId` on a check is a collection check: only a `*`
  resourceId statement satisfies it. A present id is a record check: `*` or
  that exact record matches.
- `evaluatePermissionKey` parses the key first, so a malformed key throws
  instead of silently denying.
