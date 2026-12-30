import { beforeEach, describe, expect, it, vi } from "vitest";
import { signIn as signInRequest } from "../../api/index.js";
import { getAccessToken, setAccessToken } from "../../lib/session.js";
import { signIn } from "./auth-api.js";
import { signInSchema } from "./sign-in-schema.js";

// The generated client is mocked at the *-api.ts boundary: this
// suite proves the adapter mapping (wire -> SignInResult, token
// kept memory-only), not the api itself (erp/api app.test.ts).
vi.mock("../../api/index.js", () => ({
  signIn: vi.fn(),
  useGetMe: vi.fn(),
  useSendOtp: vi.fn(),
  useSignUp: vi.fn(),
  useVerifyOtp: vi.fn(),
}));

const request = vi.mocked(signInRequest);
// Captured so tests assert the lock call without reading the
// `navigator` global directly (lint bans it).
const lockRequest = vi.fn(
  async <T>(_name: string, callback: () => Promise<T>): Promise<T> =>
    callback(),
);
const values = { email: "you@company.com", password: "long-enough" };

describe("sign-in schema (email-only, D-AUTH-06)", () => {
  it("accepts a valid email and password", () => {
    expect(signInSchema.safeParse(values).success).toBe(true);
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

describe("sign-in adapter (generated client behind auth-api.ts)", () => {
  beforeEach(() => {
    // Node has no Web Locks; sign-in serializes cookie writes
    // under the refresh lock and fails closed without one, so
    // supply a pass-through lock manager for the adapter tests.
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    lockRequest.mockClear();
    vi.stubGlobal("navigator", { locks: { request: lockRequest } });
    request.mockReset();
    setAccessToken(null);
  });

  it("sends identifier + password and keeps the access token", async () => {
    request.mockResolvedValue({
      accessToken: "token-1",
      accessTokenExpiresAt: "2026-12-23T06:00:00Z",
      identityId: "id-1",
      sessionId: "session-1",
    } as never);
    await expect(signIn(values)).resolves.toEqual({ ok: true });
    expect(request).toHaveBeenCalledWith({
      identifier: values.email,
      password: values.password,
    });
    expect(getAccessToken()).toBe("token-1");
    // Mutation proof: removing the cookie-writer lock wrapper in
    // auth-api.ts turns this red (gate 8203568742).
    expect(lockRequest).toHaveBeenCalledWith(
      "avuny-session-refresh",
      expect.any(Function),
    );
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
    expect(getAccessToken()).toBeNull();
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

describe("sign-in without Web Locks (supported-floor contract)", () => {
  it("fails closed and never runs the credential request", async () => {
    vi.stubGlobal("navigator", {});
    request.mockReset();
    await expect(signIn(values)).resolves.toMatchObject({ ok: false });
    expect(request).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
