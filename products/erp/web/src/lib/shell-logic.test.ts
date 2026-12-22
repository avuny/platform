import { describe, expect, it } from "vitest";
import { resolveGuard, resolveReturnTo } from "./guard.js";
import { directionForLocale, resolveStoredLocale } from "./language.js";
import { nextThemeMode, resolveTheme } from "./theme.js";

describe("theme resolution", () => {
  it("system follows the OS, explicit modes win", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("toggle cycles system -> light -> dark -> system", () => {
    expect(nextThemeMode("system")).toBe("light");
    expect(nextThemeMode("light")).toBe("dark");
    expect(nextThemeMode("dark")).toBe("system");
  });
});

describe("language resolution", () => {
  it("ar is rtl, en is ltr, unknown stored values fall back", () => {
    expect(directionForLocale("ar")).toBe("rtl");
    expect(directionForLocale("en")).toBe("ltr");
    expect(resolveStoredLocale("ar")).toBe("ar");
    expect(resolveStoredLocale("fr")).toBe("en");
    expect(resolveStoredLocale(null)).toBe("en");
  });
});

describe("route guard", () => {
  it("allows with a session, redirects with return-to without", () => {
    expect(resolveGuard(true, "/dashboard")).toEqual({ allow: true });
    expect(resolveGuard(false, "/dashboard")).toEqual({
      allow: false,
      redirectTo: "/sign-in",
      returnTo: "/dashboard",
    });
  });

  it("rejects open-redirect return-to values", () => {
    expect(resolveReturnTo("//evil.example")).toBe("/dashboard");
    expect(resolveReturnTo("https://evil.example")).toBe("/dashboard");
    expect(resolveReturnTo(undefined)).toBe("/dashboard");
    expect(resolveReturnTo("/dashboard")).toBe("/dashboard");
  });
});
