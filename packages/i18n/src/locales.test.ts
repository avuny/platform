// Characterisation tests for the behaviour migrated from
// avuny/books packages/i18n (which had no tests). src/locales.ts is
// byte-identical to the books original; these tests pin its
// behaviour before any cleanup.
import { describe, expect, it } from "vitest";
import {
  defaultLocale,
  getDirection,
  isLocale,
  localeLabels,
  locales,
  resolveLocale,
} from "./index.js";

describe("@avuny/i18n locales", () => {
  it("supports exactly en and ar, defaulting to en", () => {
    expect(locales).toEqual(["en", "ar"]);
    expect(defaultLocale).toBe("en");
    expect(localeLabels).toEqual({ en: "En", ar: "Ar" });
  });

  it("maps en to ltr and ar to rtl", () => {
    expect(getDirection("en")).toBe("ltr");
    expect(getDirection("ar")).toBe("rtl");
  });

  it("isLocale accepts only exact supported tags", () => {
    expect(isLocale("en")).toBe(true);
    expect(isLocale("ar")).toBe(true);
    for (const value of ["fr", "EN", "en-US", "", null, undefined, 42, {}]) {
      expect(isLocale(value)).toBe(false);
    }
  });
});

describe("resolveLocale", () => {
  it("falls back to the default for missing or empty headers", () => {
    expect(resolveLocale(null)).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
    expect(resolveLocale("")).toBe("en");
  });

  it("resolves plain, regional and upper-case tags", () => {
    expect(resolveLocale("ar")).toBe("ar");
    expect(resolveLocale("ar-EG,ar;q=0.9,en;q=0.8")).toBe("ar");
    expect(resolveLocale("AR-eg")).toBe("ar");
    expect(resolveLocale("en-US,en;q=0.9")).toBe("en");
  });

  it("honours quality values over header order", () => {
    expect(resolveLocale("en;q=0.5,ar;q=0.9")).toBe("ar");
    expect(resolveLocale("ar;q=0.1,en;q=0.9")).toBe("en");
  });

  it("excludes q=0 and unparseable-quality candidates", () => {
    expect(resolveLocale("ar;q=0,en;q=0.5")).toBe("en");
    expect(resolveLocale("ar;q=abc,en")).toBe("en");
  });

  it("falls back when no supported language is offered", () => {
    expect(resolveLocale("fr-FR,fr;q=0.9")).toBe("en");
    expect(resolveLocale("*")).toBe("en");
  });
});
