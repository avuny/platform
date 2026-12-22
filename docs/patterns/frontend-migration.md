# Pattern: books frontend -> platform migration order

Platform is a clean version of books, never worse. Every step
shippable; used-only migration and kebab-case rules apply to
anything copied (`.agents/rules/30-boundaries.md`).

## Dedupe map

| Books today | Platform home | Why |
|---|---|---|
| `apps/web/src/features/*` | logic -> product features package; markup -> ui blocks/screens/pages | mobile/admin reuse |
| generated `@/api` | product api-client behind `*-api.ts` | one client per product |
| books `packages/ui` (`@workspace/ui`, `ui/kit/`, `ui/rnr/`) | `packages/web-ui` layers, used-only, refactored to new rules; mirror in `packages/mobile-ui` (Uniwind + React Native Reusables) | one component per concept, same names/props both surfaces |
| `ui/lib/api-error` | features shared `parseApiError` | mobile needs it |
| `FieldCopy`, combobox types/hooks | features shared | platform-free |
| per-module abilities/list/delete state | `useAbilities`, `useListState`, `useConfirmAction`, `useServerAction` | repeated per module |
| separate create/update views | one form screen | duplicated markup |
| per-module pagination/common strings | i18n `common` namespace | duplicated strings |

## Order

1. Boundary lint presets at `error` from zero
   (`packages/lint-config/boundaries.mjs`, probe-tested); the ui
   packages start clean, no legacy gap to warn on.
2. Generated client from Hono OpenAPI; contracts keys only (D-0004).
3. Two-layer theme: ui roles, per-app `global.css` values.
4. Features `shared/` hooks (shared-hooks pattern).
5. One module end-to-end, web + mobile — the reference agents copy.
   Real code beats templates.
6. Other modules, one PR each.
7. Boundary lint stays `error`; any exemption is named with
   issue + expiry, never a level drop.
8. Module generator from the reference module, never before it.

Sequencing now: 030 builds web-ui + mobile-ui + Storybook first
(issue #35, starting by renaming/splitting the `packages/ui`
stub — no third ui package); 032 runs erp/web analysis + host
shells in parallel, consuming web-ui/mobile-ui, and integrates
after #35 merges. Frontend decisions:
`docs/frontend-standards.md`.
