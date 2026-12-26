import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canSubmitSignIn } from "./sign-in-logic";

// Issue #69: erp/mobile (#36) consumes the sign-in block through a
// legal export; primitives stay private behind the apps boundary
// preset (probe in packages/lint-config/boundaries.test.mjs).
describe("sign-in block", () => {
  it("canSubmit requires both fields and not pending", () => {
    expect(canSubmitSignIn({ identifier: "a@b.c", password: "x" }, false)).toBe(true);
    expect(canSubmitSignIn({ identifier: "", password: "x" }, false)).toBe(false);
    expect(canSubmitSignIn({ identifier: "  ", password: "x" }, false)).toBe(false);
    expect(canSubmitSignIn({ identifier: "a@b.c", password: "" }, false)).toBe(false);
    expect(canSubmitSignIn({ identifier: "a@b.c", password: "x" }, true)).toBe(false);
  });

  it("is exported as ./blocks/* so hosts never import primitives", () => {
    const pkg = JSON.parse(
      readFileSync(join(__dirname, "../../package.json"), "utf8"),
    ) as { exports: Record<string, unknown> };
    expect(pkg.exports["./blocks/*"]).toEqual({
      types: "./dist/blocks/*.d.ts",
      import: "./dist/blocks/*.js",
      default: "./dist/blocks/*.js",
    });
  });

  it("carries no i18n, API, auth or navigation imports", () => {
    const src = readFileSync(join(__dirname, "sign-in.tsx"), "utf8");
    expect(src).not.toMatch(/react-i18next|expo-router|@tanstack|api-client|fetch\(/);
    expect(src).not.toMatch(/nativewind|cssInterop/);
  });
});
