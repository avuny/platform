import { describe, expect, it } from "vitest";
import { directionForLocale, nextLocale, resolveStoredLocale } from "./language";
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
