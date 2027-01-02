# D-0010 — Seed sync vs admin configuration

Date: 2026-12-27. Ruled by Khaled in chat 13:01–13:51
EET, during review of the tenant package docs (PR #246):
what is required in writing code and needs type safety,
like permissions and actions, uses seed sync; what can
be configured goes to admin configuration, versioned so
a specific version can be restored, with import (override
or addition) and export in the admin dashboard. Khaled
then ruled it global — it affects any new package or
app — and approved adding it to PR #246 as a global
rule plus this record. Binding rule text lives in
`.agents/rules/35-configuration.md`; this record is the
why, not a second copy.

## Context

Platform is the shared monorepo for all Avuny SaaS apps:
reusable packages maintained once (auth the model),
logic shared, data per product. Tenant/RBAC review hit
the recurring question every kernel will hit: system
roles are code-defined and exact-synced at deploy, so
may an admin edit them? Books proves both halves —
registry-derived permission catalog with seed sync
(`syncSystemRoles`, exact-match, dead grants deleted,
roles never deleted) and admin-configured plans,
features, limits, and application composition — but
never states the boundary as a rule. Without one, each
package invents its own split, admin screens hand-type
keys, and seed-owned rows get edited and silently
erased at the next deploy.

## Decision

Three buckets, one classification test (rule file):
code references it by name and the compiler must catch
errors → code + seed sync, type-safe; a human decides
its value per product/plan/organization and changing it
needs no deploy → admin configuration; created by using
the product → org/user operational data. Admin
configuration is versioned (immutable versions with
author/time/reason/checksum/diff), rollback activates
an old version as a new version, export/import moves a
validated document (add/override/replace, dry-run,
diff preview, audit, no secrets, no undefined
permissions, no exceeding entitlement ceilings).
Grey zone: shipped default in code + admin override
layer + fallback that never blocks signup; seed-owned
rows are never edited — system-role variation is an
override layer or a cloned custom role. Every package
SPEC classifies its data into the three buckets and
links the rule.

## Consequences

- Tenant SPEC §11 shrinks to a link plus its own
  classification table; the system-role override
  question closes under this decision (immutable
  definition, override/clone for variation).
- Every future reusable package (geo, billing,
  entitlements, sync) classifies data at Gate G0;
  reviewers reject hand-typed keys in admin screens
  and edits to seed-owned rows.
- Admin apps gain a config-version surface (history,
  diff, rollback, import/export) as shared product
  machinery, not per-package invention; environment
  promotion and new-product scaffolding reuse import.
- Seed sync stays exact and safe to run every deploy;
  admin data survives deploys because sync never
  touches buckets 2 and 3.

## Alternatives rejected

- Tenant-only rule in the tenant SPEC: the boundary
  affects every package and app; a local copy drifts.
- Editable system roles in admin: exact-sync erases
  the edit at deploy — an illusion of control.
- Everything in admin configuration (runtime-defined
  permissions): loses compile-time safety; typos become
  silent denials or grants.
- Everything in code/seeds (plans and limits as code):
  every commercial change becomes a deploy; admin
  configuration exists precisely to avoid that.
- Unversioned admin rows edited in place: no rollback,
  no audit-grade history, no safe import/promotion.
