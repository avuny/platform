# Pattern: UI layers (web + native)

Refactored from the books frontend pack for `packages/web-ui`
(`@avuny/web-ui`, books `packages/ui` migrated used-only and
refactored to the new rules) and `packages/mobile-ui`
(`@avuny/mobile-ui`, same pattern on Uniwind + React Native
Reusables). Khaled directed these names/homes 2026-12-22 11:21
EET; the `packages/ui` stub is renamed/split in issue #35, never
kept as a third copy. Domain pieces start in the product.
Rules: `.agents/rules/70-frontend.md`.

## Layers, never import upward

```text
components/  primitives (shadcn-style web; mobile: React Native
             Reusables on Uniwind). No product knowledge. Private
             to each UI package.
blocks/      composed from components. No fetching, business
             state or navigation.
screens/     full layouts. Props in, callbacks out.
pages/       screen wired to a feature hook. Only layer calling
             feature hooks; no markup decisions, no t(), no routing.
providers/ hooks/ lib/
```

Web and native mirror: same folder, file name, component name and
props; only markup differs. Port a screen by keeping path + view
model and writing new markup. Logic appearing here belongs in
features. `blocks/data-table` is web-only; native lists use
`search-field`, `pager` and cards (`FlatList`/`FlashList`, never
`.map` in `ScrollView`).

## One component per concept

Each level wraps the one below; never restyles or reimplements it.
`Input` -> `TextField` (label/hint/error) -> `InputField` (form
bound, same props web/native). `Button` -> `AppButton` (public:
`label`, `loading`, `icon`) -> `SubmitButton` (form preset).
Full-screen loader is `<LoadingState fullScreen />`, not a second
component. Hosts use blocks/screens/pages; primitives never leak.

## Inventory to build from (books-used only, verified per lane)

- components: `text`, `button`, `icon-button`, `input`, `card`,
  `badge`, `chip`, `checkbox`, `segmented`, `select`, `sheet`,
  `dialog`, `skeleton`, `separator`, `list-row`.
- blocks/common: `screen-header`, `empty-state`, `error-state`,
  `loading-state`, `app-button`, `stat-tile`, `avatar-chip`,
  `confirm-dialog`. blocks/form: `form-shell`, `text-field`,
  `input-field`, `submit-button`, `otp-field`,
  `async-combobox-field`. blocks/auth: `auth-header`, `hero-band`,
  `social-button` (only when its auth slice lands).
- Domain blocks/screens/pages live with the product until a second
  product proves sharing.

## Adding a primitive

Generate, don't hand-write generatable primitives; review generated
output before commit: English strings (`Close`, `Previous`) become
required props; physical classes (`pl-`, `mr-`, `left-`) become
logical (`ps-`, `me-`, `start-`); colours are role tokens only;
kebab-case filename.

Mobile primitives come from React Native Reusables
(reactnativereusables.com — shadcn/ui for React Native, supports
NativeWind or Uniwind; we take the Uniwind variant only). Its CLI
copies component source into the repo, so mobile-ui owns and
refactors that source to these rules like web-ui owns the books
migration; it is not a runtime black-box dependency. Only
primitives mirroring a books-used web-ui component are added —
same name, same props, same layer.

## Screen patterns

- Form: view model `copy, form, submit, isPending, errorMessage,
  isLoading, loadError`; loading -> `LoadingState`, load error ->
  `ErrorState`; `FormShell` wraps the form; non-text fields via
  `Controller` with `value/onChange/disabled/errorMessage`.
- List: adapters written once (`toRowActions`,
  `toTablePagination` 1-based page <-> 0-based pageIndex); columns
  `enableSorting: false` unless the API can sort; `tabular-nums`;
  error state replaces the table, empty state inside it; mobile
  cards below `md`; delete via `ConfirmDialog` fed by
  `useConfirmAction` (stays open on error).
- Details: back icon `rtl:rotate-180`; meta as `dl` grid; dates
  arrive preformatted in the view model.
- Pages: call the feature hook, render the screen, sibling editor
  dialog/sheet; `key={id}` resets update forms; dialogs carry
  `sr-only` title/description for screen readers.

## Web -> native translation

| Web | Native |
|---|---|
| `div` | `View` |
| `h1`/`p`/`span` | `Text` (every string inside `Text`) |
| form submit | `SubmitButton onPress` |
| `onChange` / `onClick` | `onChangeText` / `onPress` |
| `disabled` input | `editable={false}` |
| `DataTable` | `FlatList` + card block |
| `Dialog` form | `Sheet` or modal route |
| `lucide-react` | `lucide-react-native` |
| `aria-label` / `hover:` | `accessibilityLabel` / `active:` |

Native: Uniwind `className` with role tokens, safe areas, keyboard,
touch targets >= 44x44, `accessibilityRole/State`, RTL logical
utilities + `I18nManager.isRTL` icon flips, Arabic on a real device.

## Styling and accessibility

Semantic roles only (`bg-card`, `text-foreground`,
`text-muted-foreground`, `border-border`, `bg-muted`,
`text-destructive`). Logical spacing/alignment; directional icons
flipped. `Skeleton` inside `aria-busy`; errors `role="alert"`;
icon-only controls labelled; decorative icons hidden; every dialog
titled + described; related inputs in `fieldset`/`legend`.

## Storybook gate

Every component/block/screen ships stories for its states on the
design board: exact labelled values, dark/light and EN/AR toggles.
No screen is built before its board entries exist.
