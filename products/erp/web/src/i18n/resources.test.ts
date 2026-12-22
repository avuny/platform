import { describe, expect, it } from "vitest";
import { ar, en } from "./resources.js";

const leafKeys = (value: unknown, prefix = ""): string[] => {
  if (typeof value !== "object" || value === null) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    leafKeys(child, prefix ? `${prefix}.${key}` : key),
  );
};

describe("i18n resources", () => {
  it("en and ar leaf keys are in exact parity", () => {
    expect(leafKeys(ar).sort()).toEqual(leafKeys(en).sort());
  });

  it("no translation is empty or a copied English string in ar", () => {
    const enLeaves = leafKeys(en);
    for (const key of enLeaves) {
      const [ns, name] = key.split(".") as [keyof typeof en, string];
      const arValue = (ar[ns] as Record<string, string>)[name];
      const enValue = (en[ns] as Record<string, string>)[name];
      expect(arValue?.trim().length).toBeGreaterThan(0);
      if (key !== "shell.appName" && key !== "auth.emailPlaceholder") {
        expect(arValue).not.toBe(enValue);
      }
    }
  });
});
