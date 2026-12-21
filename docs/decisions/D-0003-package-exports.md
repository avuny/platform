# D-0003 Package exports: dist, not source

Status: proposed (avuny-agent-037, 2026-12-22; owner/013 merge).

- Platform universal packages with compiled code export `dist/`:
  `exports["."]` = `{ types, import, default }` pointing at
  `dist/index.d.ts` / `dist/index.js`, `main`/`types` mirroring
  them, built by `tsc -p tsconfig.build.json`.
- Why: books was inconsistent — `packages/zod` exported
  `./src/index.ts` while its `main`/`types` pointed at `dist/`,
  and `packages/i18n` exported `dist/`. Source exports force
  every consumer runtime to transpile workspace TypeScript;
  dist works untranspiled in Node, Workers, Metro and Next, and
  makes turbo build outputs (`dist/**`) and `^build` ordering
  meaningful instead of decorative.
- Consumers therefore depend on the build: turbo `dependsOn:
  ["^build"]` for build/typecheck/test, and `dev` watch scripts
  per package for local iteration, as in books.
- Exceptions: config-only packages consumed by path, not by
  import of compiled code (`@avuny/tsconfig` JSON presets,
  `@avuny/lint-config` flat-config module). They declare no
  compiled exports until they ship code.
- Applies to every foundation migration (zod, utils, logger,
  hono, i18n, ui) and to new universal packages. A package that
  needs source exports names the exception in its own decision
  record before landing.
