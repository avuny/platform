// packages/zod/src/index.ts
// The only place `z` should be imported from. No Node/DOM APIs.
import { z } from "@hono/zod-openapi";

export { z };

/**
 * Locales with a Zod error map in this package. Owned here until
 * `@avuny/i18n` migrates (see docs/decisions/D-0002); its `Locale`
 * union is identical, so values pass through structurally.
 */
export const zodLocales = ["en", "ar"] as const;
export type ZodLocale = (typeof zodLocales)[number];

// One zod error map per supported locale, built once.
// `satisfies` fails the build if a ZodLocale has no zod translation.
const errorMaps = {
  en: z.locales.en().localeError,
  ar: z.locales.ar().localeError,
} satisfies Record<ZodLocale, unknown>;

/**
 * Clients (web/mobile): one user per runtime, so switching the global
 * locale is safe. Call it when the user changes language.
 */
export const setZodLocale = (locale: ZodLocale) => {
  z.config({ localeError: errorMaps[locale] });
};

/**
 * Server: call once at startup. Zod calls `getLocale()` every time it
 * formats an issue, so concurrent requests never overwrite each other's
 * language (unlike calling setZodLocale per request).
 */
export const installZodLocaleResolver = (getLocale: () => ZodLocale) => {
  z.config({ localeError: (issue) => errorMaps[getLocale()](issue) });
};
