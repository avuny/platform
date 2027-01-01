import { defaultLocale, isLocale, type Locale } from "@avuny/i18n";

export { languageStorageKey } from "./storage-keys";

// Language/dir resolution, same contract as erp/web. On mobile the
// direction is applied via I18nManager; forceRTL needs an app reload
// to take effect, so a locale switch is persisted first, then the
// direction is forced and a reload requested (app-reload.ts seam) —
// never assumed live (trap named in #36 analysis, gate F2 PR #179).

export type Direction = "ltr" | "rtl";

export const directionForLocale = (locale: Locale): Direction =>
  locale === "ar" ? "rtl" : "ltr";

export const resolveStoredLocale = (value: unknown): Locale =>
  isLocale(value) ? value : defaultLocale;

// Pure bootstrap-ordering decisions (gate F2, PR #179). Native
// direction is applied only from a SETTLED locale: the initial
// default-locale render must never forceRTL, because the persisted
// locale has not been read yet and a previous RTL flag would be
// flipped based on the wrong locale. Once settled (restore read
// finished, or the user chose), a native-direction mismatch is
// forced and a reload requested so the flip actually applies.
export type NativeDirectionDecision =
  | { action: "wait-for-restore" }
  | { action: "none" }
  | { action: "force-rtl"; rtl: boolean; reload: true };

export const decideNativeDirection = (input: {
  restoreSettled: boolean;
  locale: Locale;
  nativeIsRtl: boolean;
}): NativeDirectionDecision => {
  if (!input.restoreSettled) return { action: "wait-for-restore" };
  const rtl = directionForLocale(input.locale) === "rtl";
  if (rtl === input.nativeIsRtl) return { action: "none" };
  return { action: "force-rtl", rtl, reload: true };
};

// A user switch persists first (preference.ts), commits state only
// on a successful write, and only then may force direction +
// reload. A switch whose direction the native side already has
// needs no reload; copy changes live either way.
export const decideLocaleSwitch = (input: {
  current: Locale;
  next: Locale;
  nativeIsRtl: boolean;
}): { directionChanges: boolean; reloadRequired: boolean } => {
  const directionChanges =
    directionForLocale(input.current) !== directionForLocale(input.next);
  const reloadRequired =
    (directionForLocale(input.next) === "rtl") !== input.nativeIsRtl;
  return { directionChanges, reloadRequired };
};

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
