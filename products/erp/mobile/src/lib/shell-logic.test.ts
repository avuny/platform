import { describe, expect, it } from "vitest";
import {
  decideLocaleSwitch,
  decideNativeDirection,
  directionForLocale,
  nextLocale,
  resolveStoredLocale,
} from "./language";
import {
  isThemeMode,
  nextThemeMode,
  resolveStoredThemeMode,
  resolveTheme,
} from "./theme";

describe("language resolution", () => {
  it("maps ar to rtl and en to ltr", () => {
    expect(directionForLocale("ar")).toBe("rtl");
    expect(directionForLocale("en")).toBe("ltr");
  });
  it("toggles en <-> ar so Arabic is reachable from sign-in", () => {
    expect(nextLocale("en")).toBe("ar");
    expect(nextLocale("ar")).toBe("en");
  });
  it("falls back to the default locale for unknown stored values", () => {
    expect(resolveStoredLocale("ar")).toBe("ar");
    expect(resolveStoredLocale("fr")).toBe("en");
    expect(resolveStoredLocale(undefined)).toBe("en");
  });
});

describe("native direction bootstrap ordering (gate F2)", () => {
  it("never forces direction from the unsettled default locale", () => {
    // Persisted Arabic, native RTL, restore still in flight: the
    // default-English render must not flip the flag to LTR.
    expect(
      decideNativeDirection({ restoreSettled: false, locale: "en", nativeIsRtl: true }),
    ).toEqual({ action: "wait-for-restore" });
    expect(
      decideNativeDirection({ restoreSettled: false, locale: "ar", nativeIsRtl: false }),
    ).toEqual({ action: "wait-for-restore" });
  });
  it("restart with persisted Arabic / English matching native: no-op", () => {
    expect(
      decideNativeDirection({ restoreSettled: true, locale: "ar", nativeIsRtl: true }),
    ).toEqual({ action: "none" });
    expect(
      decideNativeDirection({ restoreSettled: true, locale: "en", nativeIsRtl: false }),
    ).toEqual({ action: "none" });
  });
  it("settled mismatch forces direction and reloads, both ways", () => {
    expect(
      decideNativeDirection({ restoreSettled: true, locale: "ar", nativeIsRtl: false }),
    ).toEqual({ action: "force-rtl", rtl: true, reload: true });
    expect(
      decideNativeDirection({ restoreSettled: true, locale: "en", nativeIsRtl: true }),
    ).toEqual({ action: "force-rtl", rtl: false, reload: true });
  });
  it("EN->AR and AR->EN switches require reload; same direction does not", () => {
    expect(decideLocaleSwitch({ current: "en", next: "ar", nativeIsRtl: false }))
      .toEqual({ directionChanges: true, reloadRequired: true });
    expect(decideLocaleSwitch({ current: "ar", next: "en", nativeIsRtl: true }))
      .toEqual({ directionChanges: true, reloadRequired: true });
    expect(decideLocaleSwitch({ current: "ar", next: "ar", nativeIsRtl: true }))
      .toEqual({ directionChanges: false, reloadRequired: false });
    // Native side already in the target direction: no reload owed.
    expect(decideLocaleSwitch({ current: "en", next: "ar", nativeIsRtl: true }))
      .toEqual({ directionChanges: true, reloadRequired: false });
  });
});

describe("theme resolution", () => {
  it("resolves system from the OS preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
  it("cycles system -> light -> dark", () => {
    expect(nextThemeMode("system")).toBe("light");
    expect(nextThemeMode("light")).toBe("dark");
    expect(nextThemeMode("dark")).toBe("system");
  });
  it("rejects unknown stored modes", () => {
    expect(isThemeMode("dark")).toBe(true);
    expect(isThemeMode("sepia")).toBe(false);
  });
  it("restores a stored mode, falls back to system otherwise", () => {
    expect(resolveStoredThemeMode("dark")).toBe("dark");
    expect(resolveStoredThemeMode("light")).toBe("light");
    expect(resolveStoredThemeMode("sepia")).toBe("system");
    expect(resolveStoredThemeMode(undefined)).toBe("system");
  });
});
