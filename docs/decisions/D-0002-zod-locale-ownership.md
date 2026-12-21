# D-0002 Zod locale ownership during foundation migration

Status: proposed (avuny-agent-037, 2026-12-21; owner merges).

- Books `@avuny/zod` type-depends on `@avuny/i18n` for
  `Locale = "en" | "ar"`, but the foundation migration order is
  zod first, i18n fifth.
- `@avuny/zod` therefore owns its supported-locale union for now:
  `zodLocales = ["en", "ar"] as const`, `type ZodLocale`. Error
  maps are `satisfies Record<ZodLocale, unknown>`, so a locale
  without a Zod translation fails the build, as in books.
- Behaviour is identical to books; the only API change is that
  `ZodLocale` is an owned type instead of a deprecated alias of
  i18n's `Locale`. The unions are identical, so an i18n `Locale`
  value passes to `setZodLocale` structurally.
- When `@avuny/i18n` migrates, revisit once: either i18n becomes
  the single home and zod imports `Locale` again, or i18n
  re-exports `ZodLocale`. One home, decided then, not duplicated
  in the meantime.
