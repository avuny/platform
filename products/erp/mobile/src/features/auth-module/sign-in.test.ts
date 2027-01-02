import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as SecureStore from "expo-secure-store";
import { signIn as signInRequest } from "../../api/index";
import {
  clearSession,
  getCachedAccessToken,
  hasSession,
  initialRouteForSession,
  readAccessToken,
  saveSession,
} from "../../lib/session";
import { signIn } from "./auth-api";
import { signInSchema } from "./sign-in-schema";

// The generated client is mocked at the *-api.ts boundary: this
// suite proves the adapter mapping (wire -> SignInResult, body
// tokens to SecureStore, origin-unset not-configured), not the
// api itself (erp/api app.test.ts). SecureStore is an in-memory
// fake; no RN runtime needed.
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

const request = vi.mocked(signInRequest);
const values = { email: "you@company.com", password: "long-enough" };

describe("sign-in schema (email-only, D-AUTH-06)", () => {
  it("accepts a valid email + password", () => {
    expect(signInSchema.safeParse(values).success).toBe(true);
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

describe("sign-in adapter (generated client behind auth-api.ts)", () => {
  beforeEach(async () => {
    request.mockReset();
    secureStore.clear();
    await clearSession();
    vi.stubEnv("EXPO_PUBLIC_API_ORIGIN", "https://api.example.test");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports not-configured when the api origin is unset, never fake success", async () => {
    vi.stubEnv("EXPO_PUBLIC_API_ORIGIN", "");
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.notConfigured",
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("sends identifier + password and persists body tokens to SecureStore", async () => {
    request.mockResolvedValue({
      accessToken: "access-1",
      accessTokenExpiresAt: "2026-12-23T06:00:00Z",
      identityId: "id-1",
      refreshToken: "refresh-1",
      sessionId: "session-1",
    } as never);
    await expect(signIn(values)).resolves.toEqual({ ok: true });
    expect(request).toHaveBeenCalledWith({
      identifier: values.email,
      password: values.password,
    });
    expect(await readAccessToken()).toBe("access-1");
    expect(getCachedAccessToken()).toBe("access-1");
    expect([...secureStore.values()]).toContain("refresh-1");
  });

  it("fails closed without a refresh token, persisting nothing", async () => {
    request.mockResolvedValue({
      accessToken: "access-1",
      accessTokenExpiresAt: "2026-12-23T06:00:00Z",
      identityId: "id-1",
      sessionId: "session-1",
    } as never);
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.signInFailed",
    });
    expect(secureStore.size).toBe(0);
    expect(getCachedAccessToken()).toBeNull();
  });

  it("maps INVALID_CREDENTIALS to the host i18n key", async () => {
    request.mockRejectedValue({
      code: "INVALID_CREDENTIALS",
      messageKey: "auth:errors.INVALID_CREDENTIALS",
    });
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.invalidCredentials",
    });
    expect(secureStore.size).toBe(0);
  });

  it("maps REQUEST_TIMEOUT to the localised timeout key", async () => {
    request.mockRejectedValue({ code: "REQUEST_TIMEOUT" });
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.requestTimeout",
    });
  });

  it("renames wire field errors onto form fields", async () => {
    request.mockRejectedValue({
      code: "VALIDATION_ERROR",
      fieldErrors: { identifier: { code: "invalid_format" } },
    });
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.signInFailed",
      fieldErrors: { email: "auth.emailInvalid" },
    });
  });
});

describe("session hydration + boot guard", () => {
  beforeEach(async () => {
    secureStore.clear();
    await clearSession();
  });

  it("reports no session and routes to sign-in on a fresh install", async () => {
    await expect(hasSession()).resolves.toBe(false);
    expect(getCachedAccessToken()).toBeNull();
    expect(initialRouteForSession(false)).toBe("/sign-in");
  });

  it("restores a stored session, hydrating the mutator cache", async () => {
    await saveSession({ accessToken: "access-9", refreshToken: "refresh-9" });
    await clearSession();
    secureStore.set("erp-mobile.access-token", "access-9");
    secureStore.set("erp-mobile.refresh-token", "refresh-9");
    expect(getCachedAccessToken()).toBeNull();
    await expect(hasSession()).resolves.toBe(true);
    expect(getCachedAccessToken()).toBe("access-9");
    expect(initialRouteForSession(true)).toBe("/(tabs)");
  });

  it("rejects an access-only partial session and clears it", async () => {
    secureStore.set("erp-mobile.access-token", "access-only");
    await expect(hasSession()).resolves.toBe(false);
    expect(secureStore.size).toBe(0);
    expect(getCachedAccessToken()).toBeNull();
  });

  it("clears both tokens when the refresh-token write fails", async () => {
    const setItem = vi.mocked(SecureStore.setItemAsync);
    setItem.mockImplementationOnce(async (key: string, value: string) => {
      secureStore.set(key, value);
    });
    setItem.mockRejectedValueOnce(new Error("secure store write failed"));
    await expect(
      saveSession({ accessToken: "access-10", refreshToken: "refresh-10" }),
    ).rejects.toThrow("secure store write failed");
    expect(secureStore.size).toBe(0);
    expect(getCachedAccessToken()).toBeNull();
    await expect(hasSession()).resolves.toBe(false);
  });
});
