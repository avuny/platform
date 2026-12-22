import { describe, expect, it } from "vitest";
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
});
