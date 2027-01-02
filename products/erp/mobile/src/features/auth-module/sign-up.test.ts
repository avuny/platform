import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendOtp as sendOtpRequest,
  signUp as signUpRequest,
  verifyOtp as verifyOtpRequest,
} from "../../api/index";
import { clearSession, readAccessToken } from "../../lib/session";
import { sendOtpCode, signUpWithOtp, verifyOtpCode } from "./auth-api";
import {
  otpCodeLength,
  signUpCodeSchema,
  signUpEmailSchema,
  signUpPasswordSchema,
} from "./sign-up-schema";

// Sign-up with OTP (issue #83 AC2), mirroring erp/web sign-up.test.ts
// + the mobile sign-in adapter pattern: the generated client is
// mocked at the *-api.ts boundary, so this suite proves step schemas
// and the wire -> result mapping (challengeId / verification token
// in memory only, body tokens to SecureStore, origin-unset
// not-configured), not the api itself (erp/api app-otp-signup tests)
// and not a live OTP round-trip.
vi.mock("../../api/index", () => ({
  signIn: vi.fn(),
  sendOtp: vi.fn(),
  verifyOtp: vi.fn(),
  signUp: vi.fn(),
  useGetMe: vi.fn(),
}));

const secureStore = new Map<string, string>();
vi.mock("expo-secure-store", () => ({
  setItemAsync: vi.fn(async (key: string, value: string) => {
    secureStore.set(key, value);
  }),
  getItemAsync: vi.fn(async (key: string) => secureStore.get(key) ?? null),
  deleteItemAsync: vi.fn(async (key: string) => {
    secureStore.delete(key);
  }),
}));

const sendRequest = vi.mocked(sendOtpRequest);
const verifyRequest = vi.mocked(verifyOtpRequest);
const signUpReq = vi.mocked(signUpRequest);
const email = "you@company.com";

describe("sign-up step schemas (email-only, D-AUTH-06)", () => {
  it("accepts a valid email, 6-digit code and password", () => {
    expect(signUpEmailSchema.safeParse({ email }).success).toBe(true);
    expect(otpCodeLength).toBe(6);
    expect(signUpCodeSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(
      signUpPasswordSchema.safeParse({ password: "long-enough" }).success,
    ).toBe(true);
  });

  it("rejects bad email, short/non-digit code and weak password with keys", () => {
    const badEmail = signUpEmailSchema.safeParse({ email: "khaled" });
    expect(badEmail.success).toBe(false);
    if (!badEmail.success) {
      expect(badEmail.error.issues.map((i) => i.message)).toContain(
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

describe("sign-up adapter (generated client behind auth-api.ts)", () => {
  beforeEach(async () => {
    sendRequest.mockReset();
    verifyRequest.mockReset();
    signUpReq.mockReset();
    secureStore.clear();
    await clearSession();
    vi.stubEnv("EXPO_PUBLIC_API_ORIGIN", "https://api.example.test");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports not-configured when the api origin is unset, never fake success", async () => {
    vi.stubEnv("EXPO_PUBLIC_API_ORIGIN", "");
    await expect(sendOtpCode(email)).resolves.toEqual({
      ok: false,
      code: "auth.notConfigured",
    });
    await expect(verifyOtpCode("challenge-1", "123456")).resolves.toEqual({
      ok: false,
      code: "auth.notConfigured",
    });
    await expect(
      signUpWithOtp({
        email,
        password: "long-enough",
        verificationToken: "proof-1",
      }),
    ).resolves.toEqual({ ok: false, code: "auth.notConfigured" });
    expect(sendRequest).not.toHaveBeenCalled();
    expect(verifyRequest).not.toHaveBeenCalled();
    expect(signUpReq).not.toHaveBeenCalled();
  });

  it("sends the identifier and returns the challenge in memory only", async () => {
    sendRequest.mockResolvedValue({
      challengeId: "challenge-1",
      expiresAt: "2026-12-23T06:05:00Z",
      resendAvailableAt: "2026-12-23T06:00:30Z",
    } as never);
    await expect(sendOtpCode(email)).resolves.toEqual({
      ok: true,
      challengeId: "challenge-1",
      resendAvailableAt: "2026-12-23T06:00:30Z",
    });
    expect(sendRequest).toHaveBeenCalledWith({ identifier: email });
    expect(secureStore.size).toBe(0);
  });

  it("maps OTP send failures to host i18n keys, never server msg", async () => {
    for (const [code, key] of [
      ["OTP_RESEND_TOO_SOON", "auth.otpResendTooSoon"],
      ["OTP_RATE_LIMITED", "auth.otpRateLimited"],
      ["OTP_DELIVERY_FAILED", "auth.otpDeliveryFailed"],
      ["NETWORK_ERROR", "auth.networkError"],
    ] as const) {
      sendRequest.mockRejectedValueOnce({
        code,
        messageKey: `auth:errors.${code}`,
        msg: "server copy",
      });
      await expect(sendOtpCode(email)).resolves.toEqual({
        ok: false,
        code: key,
      });
    }
  });

  it("verifies the code and returns the proof token in memory only", async () => {
    verifyRequest.mockResolvedValue({
      verificationToken: "proof-1",
      expiresAt: "2026-12-23T06:10:00Z",
    } as never);
    await expect(verifyOtpCode("challenge-1", "123456")).resolves.toEqual({
      ok: true,
      verificationToken: "proof-1",
    });
    expect(verifyRequest).toHaveBeenCalledWith({
      challengeId: "challenge-1",
      code: "123456",
    });
    expect(secureStore.size).toBe(0);
  });

  it("maps wrong/expired/exhausted codes to translated host keys (D-AUTH-07 no re-issue)", async () => {
    for (const [code, key] of [
      ["OTP_INVALID", "auth.otpInvalid"],
      ["OTP_EXPIRED", "auth.otpExpired"],
      ["OTP_ATTEMPTS_EXCEEDED", "auth.otpAttemptsExceeded"],
    ] as const) {
      verifyRequest.mockRejectedValueOnce({
        code,
        messageKey: `auth:errors.${code}`,
      });
      await expect(verifyOtpCode("challenge-1", "000000")).resolves.toEqual({
        ok: false,
        code: key,
      });
    }
    expect(secureStore.size).toBe(0);
  });

  it("signs up with the proof and persists both body tokens to SecureStore", async () => {
    signUpReq.mockResolvedValue({
      accessToken: "access-1",
      accessTokenExpiresAt: "2026-12-23T06:00:00Z",
      identityId: "id-1",
      refreshToken: "refresh-1",
      sessionId: "session-1",
    } as never);
    await expect(
      signUpWithOtp({
        email,
        password: "long-enough",
        verificationToken: "proof-1",
      }),
    ).resolves.toEqual({ ok: true, identityId: "id-1", sessionId: "session-1" });
    expect(signUpReq).toHaveBeenCalledWith({
      identifier: email,
      password: "long-enough",
      verificationToken: "proof-1",
    });
    expect(await readAccessToken()).toBe("access-1");
    expect([...secureStore.values()]).toContain("refresh-1");
  });

  it("fails closed without a refresh token, persisting nothing", async () => {
    signUpReq.mockResolvedValue({
      accessToken: "access-1",
      accessTokenExpiresAt: "2026-12-23T06:00:00Z",
      identityId: "id-1",
      sessionId: "session-1",
    } as never);
    await expect(
      signUpWithOtp({
        email,
        password: "long-enough",
        verificationToken: "proof-1",
      }),
    ).resolves.toEqual({ ok: false, code: "auth.signUpFailed" });
    expect(secureStore.size).toBe(0);
  });

  it("maps WEAK_PASSWORD (D-AUTH-05) and a spent proof to host keys", async () => {
    signUpReq.mockRejectedValueOnce({
      code: "WEAK_PASSWORD",
      messageKey: "auth:errors.WEAK_PASSWORD",
    });
    await expect(
      signUpWithOtp({ email, password: "short", verificationToken: "proof-1" }),
    ).resolves.toEqual({ ok: false, code: "auth.passwordTooShort" });
    signUpReq.mockRejectedValueOnce({
      code: "VERIFICATION_TOKEN_INVALID",
      messageKey: "auth:errors.VERIFICATION_TOKEN_INVALID",
    });
    await expect(
      signUpWithOtp({
        email,
        password: "long-enough",
        verificationToken: "proof-1",
      }),
    ).resolves.toEqual({ ok: false, code: "auth.verificationExpired" });
    expect(secureStore.size).toBe(0);
  });
});
