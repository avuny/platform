# Migration from books `packages/ui` (issue #35)

Source: books dev `8342c93e`, used-only audit on #35 (46 specs,
1,804 external imports, 112-file closure incl. `styles/globals.css`;
`command` + `kbd` are transitive keeps via `combobox`/`app-sidebar`,
correcting the audit's abandoned list). 111 source files ported
byte-identical except the named edits below; 16 colocated test files
carried as characterisation (138 tests).

Named divergences:
- Imports `@workspace/ui/*` -> `@avuny/web-ui/*` (self-reference;
  tsconfig paths + vitest alias for in-package resolution).
- `blocks/settings/langauge-switcher.tsx` -> `language-switcher.tsx`
  (kebab + spelling).
- `styles/globals.css` split per 40-theme: role mapping, dark
  variant, base layer and scrollbar utilities in
  `src/styles/theme.css` (export `./theme.css`, no palette values);
  `:root`/`.dark` values, shadow/motion tokens, font loading and
  `@source` move to each host app `global.css` (Storybook board
  first). Books contrast tests therefore land with the board/host
  values, not here. Sidebar scroll-cue test repointed to theme.css.
- `Control<T, any, any>` -> `Control<T, unknown, T>` (6 form files);
  `line-items` `any` casts -> `Record<string, unknown>` line records;
  date-picker clear handler `React.SyntheticEvent`; unused test
  import and stale react-hooks disable comment removed. Platform
  lint is zero-warning; books lint was report-only.
- Physical spacing -> logical (`ml/mr/pl/pr/right/text-left` ->
  `ms/me/ps/pe/end/text-start`) in blocks, alert, avatar, badge,
  button; loading spinner raw `text-gray-200` -> role colour.
  Calendar range-cell physical rounding kept verbatim (DayPicker
  range geometry; RTL check owed on the design board captures).
- Tooling aligned to platform, not books: typescript ~5.8.3,
  vitest 3.2.3, eslint ^9.28.0 (books: TS 6, vitest 4, eslint 10).
  Runtime dependency ranges are books' exactly. Dropped deps with
  no closure consumer: `@fontsource-variable/geist`, `shadcn`,
  `tailwindcss`, `tw-animate-css` (host global.css owns them),
  `@shadcn/react`, `embla-carousel-react`, `recharts`, `shiki`,
  `react-resizable-panels`, `zod`, `clsx` (via `cn`).
- Exports mirror books subpaths (`./components/*`, `./blocks/*`,
  `./providers/*`, `./hooks/*`, `./lib/*`) plus `./theme.css`;
  books `./globals.css` and `./types/*` not carried (no types dir
  in closure; values are host-owned).

Still owed on #35: mobile-ui mirror, Storybook both + captures
en/ar x dark/light + AA, boundary lint presets (PR #34 cure, 013),
033/025 exact-head review. Author never merges own PR.
