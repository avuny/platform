import { describe, expect, it, vi } from "vitest";
import { hostAuthErrorKey } from "./auth-api.js";
import {
  otpCodeLength,
  signUpCodeSchema,
  signUpEmailSchema,
  signUpPasswordSchema,
} from "./sign-up-schema.js";

// Generated hooks are mocked at the *-api.ts boundary (sign-in.test.ts
// pattern): this suite proves step schemas + server-code -> host-key
// mapping; the live flow is proven by erp/api integration tests and
// exact-head captures.
vi.mock("../../api/index.js", () => ({
  signIn: vi.fn(),
  useGetMe: vi.fn(),
  useSendOtp: vi.fn(),
  useSignUp: vi.fn(),
  useVerifyOtp: vi.fn(),
}));

describe("sign-up step schemas (email-only, D-AUTH-06)", () => {
  it("accepts a valid email, 6-digit code and password", () => {
    expect(signUpEmailSchema.safeParse({ email: "you@company.com" }).success)
      .toBe(true);
    expect(otpCodeLength).toBe(6);
    expect(signUpCodeSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(
      signUpPasswordSchema.safeParse({ password: "long-enough" }).success,
    ).toBe(true);
  });

  it("rejects bad email, short/non-digit code and weak password with keys", () => {
    const email = signUpEmailSchema.safeParse({ email: "khaled" });
    expect(email.success).toBe(false);
    if (!email.success) {
      expect(email.error.issues.map((i) => i.message)).toContain(
        "auth.emailInvalid",
      );
    }
    for (const code of ["12345", "12345a", ""]) {
      const result = signUpCodeSchema.safeParse({ code });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.map((i) => i.message)).toContain(
          code === "" ? "auth.codeRequired" : "auth.codeInvalid",
        );
      }
    }
    const password = signUpPasswordSchema.safeParse({ password: "short" });
    expect(password.success).toBe(false);
    if (!password.success) {
      expect(password.error.issues.map((i) => i.message)).toContain(
        "auth.passwordTooShort",
      );
    }
  });
});

describe("server code -> host i18n key mapping", () => {
  it("maps OTP and sign-up codes, never rendering server msg", () => {
    const cases: Array<[string, string]> = [
      ["OTP_INVALID", "auth.otpInvalid"],
      ["OTP_EXPIRED", "auth.otpExpired"],
      ["OTP_ATTEMPTS_EXCEEDED", "auth.otpAttemptsExceeded"],
      ["OTP_RESEND_TOO_SOON", "auth.otpResendTooSoon"],
      ["OTP_RATE_LIMITED", "auth.otpRateLimited"],
      ["OTP_DELIVERY_FAILED", "auth.otpDeliveryFailed"],
      ["VERIFICATION_TOKEN_INVALID", "auth.verificationExpired"],
      ["WEAK_PASSWORD", "auth.passwordTooShort"],
      ["INVALID_CREDENTIALS", "auth.invalidCredentials"],
      ["NETWORK_ERROR", "auth.networkError"],
    ];
    for (const [code, key] of cases) {
      expect(
        hostAuthErrorKey(
          { code, messageKey: `auth:errors.${code}`, msg: "server copy" },
          "auth.signUpFailed",
        ),
      ).toBe(key);
    }
  });

  it("falls back for unknown codes", () => {
    expect(hostAuthErrorKey({ code: "SOMETHING_NEW" }, "auth.signUpFailed"))
      .toBe("auth.signUpFailed");
    expect(hostAuthErrorKey(new Error("boom"), "auth.signUpFailed"))
      .toBe("auth.signUpFailed");
  });
});
