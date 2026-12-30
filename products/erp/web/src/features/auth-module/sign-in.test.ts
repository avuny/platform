import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  signIn as signInRequest,
  useSignUp,
} from "../../api/index.js";
import { getAccessToken, setAccessToken } from "../../lib/session.js";
import { signIn, useSignUpWithOtp } from "./auth-api.js";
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
  // The localStorage backing map is shared with the "other tab"
  // in the epoch tests below: the generation counter in it is
  // the cross-tab invalidation signal.
  let store = new Map<string, string>();
  beforeEach(() => {
    // Node has no Web Locks; supply a pass-through lock manager
    // for the adapter tests (the no-Web-Locks fallback has its
    // own describe below).
    store = new Map<string, string>();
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

  it("failed sign-in does not invalidate other tabs (no epoch publish)", async () => {
    // Gate 8205178719 finding 2: a mistyped password in this tab
    // must not sign out a working tab. The shared epoch is the
    // invalidation signal other tabs watch; a failed credential
    // request must leave it (and the existing session) untouched.
    store.set("avuny.session-generation", "1000");
    setAccessToken("token-other-tab");
    request.mockRejectedValue({
      code: "INVALID_CREDENTIALS",
      messageKey: "auth:errors.INVALID_CREDENTIALS",
    });
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.invalidCredentials",
    });
    expect(store.get("avuny.session-generation")).toBe("1000");
    expect(getAccessToken()).toBe("token-other-tab");
  });

  it("publishes the epoch only after the server confirms success", async () => {
    store.set("avuny.session-generation", "2000");
    let epochDuringRequest: string | undefined;
    request.mockImplementation(async () => {
      epochDuringRequest = store.get("avuny.session-generation");
      return {
        accessToken: "token-2",
        accessTokenExpiresAt: "2026-12-23T06:00:00Z",
        identityId: "id-2",
        sessionId: "session-2",
      } as never;
    });
    await expect(signIn(values)).resolves.toEqual({ ok: true });
    // Not before/during the credential request...
    expect(epochDuringRequest).toBe("2000");
    // ...but published by the time sign-in resolves, inside the
    // cookie-writer lock, so a queued refresh in another tab
    // cannot present the new cookie under the old epoch.
    expect(store.get("avuny.session-generation")).toBe("2001");
    expect(getAccessToken()).toBe("token-2");
  });

  it("sign-up publishes the epoch only after server success", async () => {
    // Direct sign-up ordering regression (gate 8210527481
    // not-verified list): same probe-before / publish-after
    // contract as sign-in, proven on the sign-up path itself.
    store.set("avuny.session-generation", "3000");
    let epochDuringRequest: string | undefined;
    const mutateAsync = vi.fn(async () => {
      epochDuringRequest = store.get("avuny.session-generation");
      return {
        accessToken: "token-signup",
        identityId: "id-signup",
        sessionId: "session-signup",
      };
    });
    vi.mocked(useSignUp).mockReturnValue({ mutateAsync } as never);
    const { signUpWithOtp } = useSignUpWithOtp();
    await expect(
      signUpWithOtp({
        email: values.email,
        password: values.password,
        verificationToken: "verification-1",
      }),
    ).resolves.toEqual({
      ok: true,
      identityId: "id-signup",
      sessionId: "session-signup",
    });
    expect(epochDuringRequest).toBe("3000");
    expect(store.get("avuny.session-generation")).toBe("3001");
    expect(getAccessToken()).toBe("token-signup");
    expect(lockRequest).toHaveBeenCalledWith(
      "avuny-session-refresh",
      expect.any(Function),
    );
  });

  it("failed sign-up does not invalidate other tabs (no epoch publish)", async () => {
    store.set("avuny.session-generation", "4000");
    setAccessToken("token-other-tab");
    const mutateAsync = vi.fn(async () => {
      throw {
        code: "VALIDATION_ERROR",
        messageKey: "auth:errors.VALIDATION_ERROR",
      };
    });
    vi.mocked(useSignUp).mockReturnValue({ mutateAsync } as never);
    const { signUpWithOtp } = useSignUpWithOtp();
    await expect(
      signUpWithOtp({
        email: values.email,
        password: values.password,
        verificationToken: "verification-1",
      }),
    ).resolves.toEqual({ ok: false, code: "auth.signUpFailed" });
    expect(store.get("avuny.session-generation")).toBe("4000");
    expect(getAccessToken()).toBe("token-other-tab");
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

describe("sign-in without Web Locks (fallback serialization)", () => {
  it("still signs in via the lease fallback", async () => {
    // Gate 8205178719 finding 6: Web Locks must not be a silent
    // browser floor. Without it, the localStorage-lease fallback
    // serializes the cookie write and sign-in proceeds.
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      get length() {
        return store.size;
      },
      key: (index: number) => [...store.keys()][index] ?? null,
    });
    vi.stubGlobal("navigator", {});
    request.mockReset();
    request.mockResolvedValue({
      accessToken: "token-fallback",
      accessTokenExpiresAt: "2026-12-23T06:00:00Z",
      identityId: "id-1",
      sessionId: "session-1",
    } as never);
    await expect(signIn(values)).resolves.toEqual({ ok: true });
    expect(request).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe("token-fallback");
    // Intent released after the cookie write.
    expect(
      [...store.keys()].filter((key) =>
        key.startsWith("avuny.session-refresh-lock"),
      ),
    ).toEqual([]);
    vi.unstubAllGlobals();
  });
});
