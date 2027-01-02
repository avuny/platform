import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canSubmitSignUp, type SignUpValues } from "./sign-up-logic";

// Issue #83: erp/mobile consumes the sign-up block through a legal
// export; primitives stay private behind the apps boundary preset
// (sign-in.test.ts pattern). Steps mirror erp/web sign-up:
// email -> code -> password.
const filled: SignUpValues = {
  email: "layla@company.com",
  code: "123456",
  password: "secret-password",
};

describe("sign-up block", () => {
  it("canSubmit gates each step on its own field and not pending", () => {
    expect(canSubmitSignUp("email", filled, 6, false)).toBe(true);
    expect(canSubmitSignUp("email", { ...filled, email: "" }, 6, false)).toBe(false);
    expect(canSubmitSignUp("email", { ...filled, email: "  " }, 6, false)).toBe(false);
    expect(canSubmitSignUp("code", filled, 6, false)).toBe(true);
    expect(canSubmitSignUp("code", { ...filled, code: "12345" }, 6, false)).toBe(false);
    expect(canSubmitSignUp("code", { ...filled, code: "" }, 6, false)).toBe(false);
    expect(canSubmitSignUp("password", filled, 6, false)).toBe(true);
    expect(canSubmitSignUp("password", { ...filled, password: "" }, 6, false)).toBe(false);
    for (const step of ["email", "code", "password"] as const) {
      expect(canSubmitSignUp(step, filled, 6, true)).toBe(false);
    }
  });

  it("code completeness follows the host-supplied length, not a baked-in 6", () => {
    expect(canSubmitSignUp("code", { ...filled, code: "1234" }, 4, false)).toBe(true);
    expect(canSubmitSignUp("code", filled, 4, false)).toBe(false);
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
    const src = readFileSync(join(__dirname, "sign-up.tsx"), "utf8");
    expect(src).not.toMatch(/react-i18next|expo-router|@tanstack|api-client|fetch\(/);
    expect(src).not.toMatch(/nativewind|cssInterop/);
  });

  it("composes the OTP block for the code step instead of a second code input", () => {
    const src = readFileSync(join(__dirname, "sign-up.tsx"), "utf8");
    expect(src).toContain("from './otp'");
    expect(src).toContain("<OtpField");
  });
});
