# @avuny/i18n

Shared locale types, default locale, and `resolveLocale`.
Migrated from `avuny/books` `packages/i18n`; books keeps running on its own copy untouched.

## API

- `locales` — `["en", "ar"] as const`; `type Locale` is its union.
- `localeLabels` — `Record<Locale, string>` display labels.
- `defaultLocale` — `"en"`.
- `isLocale(value)` — type guard for unknown input.
- `resolveLocale(header)` — picks the best supported locale from an
  Accept-Language header (quality values and region tags handled),
  falling back to `defaultLocale`.

Abandoned from books (zero consumers outside `packages/i18n`,
verified by import audit 2026-12-22): `getDirection`, `type Direction`
and the internal `directions` map.

No dependencies, no Node/DOM APIs; safe in every runtime.

## Who may import

Any product surface or universal package. This package imports from
no product and no other `@avuny/*` package.
