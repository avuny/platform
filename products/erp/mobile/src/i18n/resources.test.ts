import { createInstance } from "i18next";
import ICU from "i18next-icu";
import { describe, expect, it } from "vitest";
import { errorMessageValues } from "../features/auth-module/sign-in-schema";
import { ar, en } from "./resources";

// en/ar leaf-key parity (contracts carry keys only, D-0004).
const leafKeys = (value: unknown, prefix = ""): string[] =>
  typeof value === "object" && value !== null
    ? Object.entries(value).flatMap(([key, child]) =>
        leafKeys(child, prefix ? `${prefix}.${key}` : key),
      )
    : [prefix];

describe("shell resources", () => {
  it("has identical en/ar leaf keys", () => {
    expect(leafKeys(ar).sort()).toEqual(leafKeys(en).sort());
  });

  it("interpolates {min} in passwordTooShort, never renders it literally", async () => {
    const i18n = createInstance();
    await i18n.use(ICU).init({
      lng: "en",
      resources: {
        en: { translation: en },
        ar: { translation: ar },
      },
      interpolation: { escapeValue: false },
    });
    const values = errorMessageValues("auth.passwordTooShort");
    expect(values).toEqual({ min: 8 });
    expect(i18n.t("auth.passwordTooShort", values)).toBe(
      "Password must be at least 8 characters.",
    );
    await i18n.changeLanguage("ar");
    const arabic = i18n.t("auth.passwordTooShort", values);
    expect(arabic).toContain("8");
    expect(arabic).not.toContain("{min}");
    expect(errorMessageValues("auth.invalidCredentials")).toBeUndefined();
  });
});
