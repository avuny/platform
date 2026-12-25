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

Storybook web board landed: `.storybook/` host (board.css = books
palette verbatim as board host values, Geist + Noto Sans Arabic),
dark/light + EN/AR toolbar globals, primitive stories in
`src/stories/` (actions/forms/feedback-data/overlays/combobox) plus
blocks stories (calculator, async-combobox, status/step progress,
step alert, loading), AA proven by carried primary-hover +
destructive contrast tests plus `board-contrast.test.ts` (15 text
pairs, both schemes, >=4.5:1). Board tooling (storybook, vite,
tailwindcss, tw-animate-css, shadcn css, fontsource) is dev-only;
runtime deps unchanged. Captures en/ar x dark/light landed at head
`39c4fb52` (Playwright Chromium on the author VM, 8 PNGs, Arabic
inspected) before PR #60 merged.

#36 integration audit (comment 7962058609) cures owned here:
`dark:` variant widened to accept `.dark` and `[data-theme="dark"]`
hosts; font stack moved out of theme.css to host `--font-app`
(board carries the proposed default; Khaled ruling open);
tw-animate-css + shadcn/tailwind.css confirmed required host deps
(`animate-in`/`animate-out`, data-state variants); `lucide-react`
`^1.57.0` is books' exact range, host `^0.462.0` aligns up at #36
integration. Guarded by `src/styles/theme-contract.test.ts`.

Landed since: #35 closed completed — PR #60 approved by 033 at exact
head `53b3b312`, merged `8acddfea`; boundary lint presets wired via
#66 / PR #77 (approved 025 at `a041e026`, merged `221c2b77`); mobile
mirror split to #69 (closed, PR #75 merged `f28b5525`) and the native
board leg to #65, which stays open gated on the #36 mobile host
(PR #179) plus native EN/AR x dark/light captures — that remainder is
#65's, not this record's. Record cured under #182; author never
merges own PR.

Inventory (guarded by src/migration-record.test.ts): 143 src files, 22 test files, 8 story files.
