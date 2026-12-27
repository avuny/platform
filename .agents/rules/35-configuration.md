# Configuration: seed sync vs admin configuration

Global rule for every package and product. Decision record:
`docs/decisions/D-0010-seed-vs-admin-configuration.md`.
Package specs classify their own data under this rule and
link here; they never copy it (one rule, one home).

## Classification test

Every piece of data a package or product holds falls in
exactly one bucket:

1. **Code + seed sync** — code references it by name and
   the compiler must catch a typo, a missing case, or an
   invalid pair. Modules, actions, permission keys, events,
   `access:mode`, system-role definitions, member types,
   registry derivation rules. Declared in code (the product
   register module), type-safe, changed by deploy.
2. **Admin configuration** — a human decides its value
   per product, plan, or organization, and changing it
   must not need a deploy. Plans, prices, features and
   limits per plan, business-application composition,
   new-organization defaults, module overrides, app types.
   Edited as data from the product admin app.
3. **Org/user operational data** — created by using the
   product: organizations, memberships, invitations,
   custom roles and assignments, branch records, domain
   rows. Owned by the tenant/user lifecycle, never by
   seed sync and never by admin configuration.

If both tests seem to apply, split the item: the
definition (shape, keys, allowed values) is bucket 1,
the chosen value is bucket 2. Never resolve the tension
by hand-typing keys into data or by hardcoding values
into code.

## Seed sync semantics

- Registry declarations are typed: permission keys are a
  derived union, only valid action/resource pairs compile;
  catalog, events, navigation and audit actions are
  derived from the registry, never maintained twice.
- Storage is plain text typed from the registry, so a
  registry change needs no migration.
- Deploy seed sync exact-matches seed-owned rows to the
  code definition: creates/updates what changed, deletes
  dead grants and statements the registry no longer
  defines, reports a summary, and is idempotent and
  transactional. Definitions are validated against the
  registry before any write.
- Seed sync never deletes roles, organizations, or any
  bucket-3 row; it never overwrites admin configuration
  (bucket 2) or operational data (bucket 3). Per-catalog
  semantics (exact-sync, structural-only, insert-only)
  are declared in the owning package spec.
- Seed-owned rows are never edited by hand or by admin
  screens. A screen that appears to edit one is a defect:
  the next deploy would silently erase the edit.

## Admin configuration versioning

- Every admin save creates an immutable config version:
  version number, author, timestamp, reason, checksum,
  full document, and diff against the previous version.
  History is never rewritten.
- Rollback activates an old version as a new version,
  after diff preview; it never mutates or deletes the
  versions in between.
- Export is one document carrying `schemaVersion`,
  product identity, registry fingerprint, and the config
  payload. Secrets, credentials, and bucket-3 operational
  data are never exported.
- Import has three explicit modes: **add** (only new
  keys, existing values untouched), **override**
  (imported keys win, other keys kept), **replace**
  (the document becomes the whole configuration).
  Every import is dry-run first: validate against the
  current registry, show the diff, then apply as a new
  version with an audit event.
- Import and admin editing cannot grant a permission the
  registry does not define, cannot exceed entitlement
  ceilings, and cannot widen access beyond what the
  acting admin holds. Unknown keys reject the import
  with the offending keys named.
- Environment promotion is export from one environment
  and import into another under the same validation;
  there is no direct database copy path.

## Grey zone: shipped default + override layer

- Where a value ships with the product but a human may
  tune it: shipped default in code, admin override layer
  on top, graceful fallback to the default when the
  override is absent or invalid. Invalid or missing
  admin data degrades visibly and logs; it never blocks
  signup, login, or organization creation.
- System roles are the canonical case: the definition is
  bucket 1, immutable except by code seed. Variation is
  an override layer over the seed or a cloned custom
  role — never an edit to the seed-owned row. Removing
  the override restores the shipped default.
- Assignment decides what appears; the plan decides what
  is granted. Presentation (admin composition) never
  grants entitlement, and entitlement never decides
  presentation.

## Package obligations

- Every package SPEC classifies its data into the three
  buckets in a table, names its seed-sync semantics per
  catalog, and links this rule. Classification is part of
  Gate G0 review for any new reusable package.
- Admin screens present derived catalogs; they never
  accept hand-typed permission, module, feature, or
  limit keys.
- A new product scaffolds by declaring its register
  module (bucket 1) and importing a proven config version
  (bucket 2), then adjusting — not by copying rows.
