import { defaultLocale, isLocale, type Locale } from "@avuny/i18n";

// Language/dir resolution. Storage key must match the pre-paint
// script in index.html.
export const languageStorageKey = "erp-web:language";

export type Direction = "ltr" | "rtl";

export const directionForLocale = (locale: Locale): Direction =>
  locale === "ar" ? "rtl" : "ltr";

export const resolveStoredLocale = (value: unknown): Locale =>
  isLocale(value) ? value : defaultLocale;

// Digit policy is an open Khaled item (frontend-standards §7).
// Proposed default until ruled: Latin digits for money/ids with
// dir="ltr" isolation, matching books practice. Do not invent a
// different policy in screens; change it here once, when ruled.
export const digitPolicy = {
  numberingSystem: "latn",
  isolateMoneyAndIds: true,
} as const;
