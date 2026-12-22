import { describe, expect, it } from "vitest";
import { signIn } from "./auth-api";
import { signInSchema } from "./sign-in-schema";

describe("sign-in schema (email-only, D-AUTH-06)", () => {
  it("accepts a valid email + password", () => {
    expect(
      signInSchema.safeParse({ email: "a@b.co", password: "12345678" })
        .success,
    ).toBe(true);
  });
  it("rejects a username identifier and short passwords with keys", () => {
    const bad = signInSchema.safeParse({ email: "khaled", password: "123" });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      const messages = bad.error.issues.map((issue) => issue.message);
      expect(messages).toContain("auth.emailInvalid");
      expect(messages).toContain("auth.passwordTooShort");
    }
  });
});

describe("sign-in adapter stub", () => {
  it("reports not-configured until #26 merges, never fake success", async () => {
    await expect(
      signIn({ email: "a@b.co", password: "12345678" }),
    ).resolves.toEqual({ ok: false, code: "auth.notConfigured" });
  });
});
