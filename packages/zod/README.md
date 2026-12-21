# @avuny/zod

Single source of truth for Zod and locale-aware validation error
messages. Migrated from `avuny/books` `packages/zod`; books keeps
running on its own copy untouched.

## Rule

Import `z` only from `@avuny/zod` across the entire repository.
Never import `zod` or `@hono/zod-openapi` directly — this package is
the one place the Zod instance and its locale configuration live.

## API

- `z` — Zod re-exported from `@hono/zod-openapi`, so schemas carry
  the `.openapi()` extension.
- `zodLocales` — `["en", "ar"] as const`; `type ZodLocale` is its
  union. Owned here until `@avuny/i18n` migrates
  ([D-0002](../../docs/decisions/D-0002-zod-locale-ownership.md)).
- `setZodLocale(locale)` — clients (web/mobile), one user per
  runtime: switch the global validation-message locale when the
  user changes language.
- `installZodLocaleResolver(getLocale)` — server, call once at
  startup: `getLocale()` is consulted every time an issue is
  formatted, so concurrent requests never overwrite each other's
  language.

No Node/DOM APIs; safe in every runtime.

## Who may import

Any product surface or universal package. This package imports from
no product and no other `@avuny/*` package.
