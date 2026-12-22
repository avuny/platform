import { describe, expect, it } from "vitest";
import { signIn } from "./auth-api.js";
import { mapSignInError } from "./map-server-errors.js";
import { signInSchema } from "./sign-in-schema.js";

describe("sign-in schema (email-only, D-AUTH-06)", () => {
  it("accepts a valid email and password", () => {
    const result = signInSchema.safeParse({
      email: "you@company.com",
      password: "long-enough",
    });
    expect(result.success).toBe(true);
  });

  it("rejects a username identifier and short password with keys", () => {
    const result = signInSchema.safeParse({
      email: "khaled",
      password: "short",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const keys = result.error.issues.map((issue) => issue.message);
      expect(keys).toContain("auth.emailInvalid");
      expect(keys).toContain("auth.passwordTooShort");
    }
  });

  it("reports required fields with keys", () => {
    const result = signInSchema.safeParse({ email: "", password: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const keys = result.error.issues.map((issue) => issue.message);
      expect(keys).toContain("auth.emailRequired");
      expect(keys).toContain("auth.passwordRequired");
    }
  });
});

describe("sign-in stub adapter", () => {
  it("reports not-configured until auth contracts merge", async () => {
    const result = await signIn({
      email: "you@company.com",
      password: "long-enough",
    });
    expect(result).toEqual({ ok: false, code: "auth.notConfigured" });
    expect(
      mapSignInError(result as Extract<typeof result, { ok: false }>),
    ).toEqual({ formErrorKey: "auth.notConfigured", fieldErrors: {} });
  });
});
