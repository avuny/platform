import { defaultLocale, isLocale, type Locale } from "@avuny/i18n";

// Language/dir resolution, same contract as erp/web. On mobile the
// direction is applied via I18nManager; forceRTL needs an app reload
// to take effect, so a locale switch is persisted first and applied
// on next boot — never assumed live (trap named in #36 analysis).
export const languageStorageKey = "erp-mobile:language";

export type Direction = "ltr" | "rtl";

export const directionForLocale = (locale: Locale): Direction =>
  locale === "ar" ? "rtl" : "ltr";

export const resolveStoredLocale = (value: unknown): Locale =>
  isLocale(value) ? value : defaultLocale;

// The sign-in language switcher toggles through this helper so the
// entry path to Arabic is unit-tested, not just wired in JSX.
export const nextLocale = (locale: Locale): Locale =>
  locale === "ar" ? "en" : "ar";

// Digit policy is an open Khaled item (frontend-standards §7).
// Proposed default until ruled: Latin digits for money/ids,
// matching erp/web. Change it here once, when ruled.
export const digitPolicy = {
  numberingSystem: "latn",
  isolateMoneyAndIds: true,
} as const;
