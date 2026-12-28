# Role contracts

Pure RBAC contracts for the tenancy/RBAC lane (parent issue #57): permission
grammar, catalogue validation and statement evaluation. No database
schema, tables or migrations, and no tenancy import — statements in, decisions out. Product
resources are never hardcoded here; each product injects its own catalogue
through its register module.

## Modules

- `constants.ts` — wildcard, token patterns, resource-id limits and the
  `allow`/`deny` effect set.
- `permission-key.ts` — books grammar `<action>:<resource>`. The canonical
  emitted form is kebab-case resource in the key, snake_case stored; the
  parser also accepts the approved compatibility forms (snake_case keys and
  trailing/doubled hyphens, normalised to snake_case — #163 matrix B8/B9).
  Malformed keys throw; wildcards are never valid in a key.
- `catalogue.ts` — the injected per-product permission catalogue shape and
  its validation.
- `validator.ts` — statement validation against an injected catalogue,
  reporting stable problem codes.
- `errors.ts` — stable codes + message keys only. No prose in contracts;
  translations live in i18n/intl. Shipped codes/keys are immutable.
- `schemas.ts` — zod schemas for effects and statements.
- `evaluator.ts` — pure statement evaluation: a matching deny beats any
  allow at any specificity, no match denies, and an empty statement set
  denies everything. Unrecognised effects fail closed; an empty-string
  statement-side resource id never matches.

## Semantics worth knowing

- Two statement defaults enlarge the grant, so state them explicitly at
  call sites: a missing `effect` defaults to `allow`, and a missing
  statement `resourceId` defaults to `*` (all records).

- Absent or empty-string `resourceId` on a check is a collection check:
  only a `*` resourceId statement satisfies it. A present non-empty id is a
  record check: `*` or that exact record matches.
- `evaluatePermissionKey` parses the key first, so a malformed key throws
  instead of silently denying.
