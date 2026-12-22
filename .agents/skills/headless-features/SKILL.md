# Skill: headless feature module

Procedure for building one frontend module. Rules:
`.agents/rules/70-frontend.md`. Patterns: `docs/patterns/`.

## Module anatomy (product features package)

```text
src/<module>/
  index.ts            public API: types, view-models, copy + screen hooks
  types.ts            re-export contract types; UI-only types beside them
  view-models.ts      copy + view-model types per screen
  <module>-api.ts     ONLY file importing the generated client
  <module>-api.test.ts  normalizers tested
  lib/                pure rules/payload shaping, each with .test.ts
  use-<module>-copy.ts
  use-<module>-list-screen.ts / -details-screen.ts / -form.ts
```

Skip unneeded files; never rename the pattern per module. A module
never imports another module's internals — its `index.ts`, or move
shared code to `shared/`. `lib/` never imports the api file. Zod
from `@avuny/zod`, never bare `zod`. Translations live in i18n
(D-0004); copy hooks own namespace + keys only.

## Shared helpers — use, never rewrite per module

`useListState`, `useStepBackOnEmptyPage`, `useServerAction`,
`useConfirmAction`, `useAbilities`, `usePaginationCopy`,
`parseApiError`, `useCursorOptions`, `useCreateOption`,
`useAsyncComboboxCopy`; types `Action`, `FieldCopy`,
`PaginationCopy`. Detail: `docs/patterns/shared-hooks.md`.
Pickers over growable lists: `docs/patterns/async-combobox.md`.

## Contracts of the pattern

- Controller hooks return a view model: plain data + callbacks.
  Web, admin and mobile screens receive the same view model.
- `<module>-api.ts` is the only place that knows the generated
  client shape; if it changes, fix it there. Stable empty array
  (`NO_ITEMS`), never `[]` literal as default data. Never send
  `search: ""` (`search || undefined`). Payloads trim and convert
  `""` to `null`. Cache invalidation by generated query-key prefix.
- Copy hooks: one namespace per module, `common` for shared
  actions/pagination/combobox/generic error; interpolate, never
  concatenate; Arabic six plural forms; dates/numbers via `Intl`
  in the controller, preformatted strings in the view model.
- Permissions: keys `"<action>:<resource>"` kebab-case, deny beats
  allow, no match denied. Gate with `useAbilities` (keys a
  module-level constant); not allowed = omit callback/action;
  server business rule = `disabled: true`.
- Forms: one form screen serves create/update; schemas derived
  from contracts; `keepDirtyValues` so refetch never erases typing.
- Errors: show the server-localized message via `parseApiError`;
  never map error codes to frontend text (messageKey pattern).

## Build order, gate after each step

0. Clarify fields, endpoints, permissions, screens, platforms,
   business rules. State assumptions; owner-only decisions escalate.
1. Contracts — typecheck. 2. Server endpoints — endpoint tests
   (missing endpoints on a frontend-only task: stop and say so).
3. Regenerate client — hooks exist. 4. Feature module — tests pass.
5. UI blocks/screens/pages — LTR+RTL, light+dark, Storybook states.
6. Host routes — navigation works. 7. Verify definition of done.

## Definition of done

Code in its named layer, nothing copied; web/mobile share hooks,
copy keys and view models; loading/empty/error states exist
(error != empty != stale); actions permission-gated; en+ar checked
in RTL, dark mode and narrow screen; `.env.example` updated;
typecheck, lint, tests green on the exact head.
