import { ApiError } from "@avuny/api-client/errors";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  signIn as signInRequest,
  useSignUp,
} from "../../api/index.js";
import { getAccessToken, setAccessToken } from "../../lib/session.js";
import {
  AUTH_LOCK_WAIT_TIMEOUT_MS,
  signIn,
  useSignUpWithOtp,
} from "./auth-api.js";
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
  async <T>(
    _name: string,
    optionsOrCallback: { signal: AbortSignal } | (() => Promise<T>),
    maybeCallback?: () => Promise<T>,
  ): Promise<T> =>
    (typeof optionsOrCallback === "function"
      ? optionsOrCallback
      : maybeCallback!)(),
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
    // Supply a pass-through lock manager for the adapter tests
    // (the no-Web-Locks refusal has its own describe below).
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
      { signal: expect.any(AbortSignal) },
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
    // The wire shape: the mutator throws ApiError with the HTTP
    // status on a definitive 4xx rejection (no cookie set).
    request.mockRejectedValue(
      new ApiError({
        code: "INVALID_CREDENTIALS",
        messageKey: "auth:errors.INVALID_CREDENTIALS",
        status: 401,
      }),
    );
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.invalidCredentials",
    });
    expect(store.get("avuny.session-generation")).toBe("1000");
    expect(getAccessToken()).toBe("token-other-tab");
    // Definitive rejection clears the pending marker.
    expect(
      store.get("avuny.session-replacement-pending"),
    ).toBeUndefined();
  });

  it("definitive rejection does not erase an earlier unresolved marker", async () => {
    // Gate 8219926630: an earlier ambiguous replacement left the
    // marker; a retry with a wrong password is definitively
    // rejected, which proves only that THIS attempt did not
    // replace the cookie. The earlier marker must survive.
    store.set("avuny.session-generation", "1050");
    store.set("avuny.session-replacement-pending", "earlier-unresolved");
    setAccessToken("token-alice");
    request.mockRejectedValue(
      new ApiError({ code: "INVALID_CREDENTIALS", status: 401 }),
    );
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.invalidCredentials",
    });
    expect(store.get("avuny.session-replacement-pending")).toBe(
      "earlier-unresolved",
    );
    expect(store.get("avuny.session-generation")).toBe("1050");
    store.delete("avuny.session-replacement-pending");
  });

  it("ambiguous credential failure compensates instead of clearing the marker", async () => {
    // Gate 8219687707 finding 2: a transport/body-read failure
    // may follow a committed sign-in (cookie already replaced).
    // The marker must not clear on the throw alone: verified
    // compensating sign-out first, then expire + clear.
    store.set("avuny.session-generation", "1100");
    setAccessToken("token-alice");
    const fetchImpl = vi.fn(
      async () => new Response("true", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchImpl);
    request.mockRejectedValue(new TypeError("body stream failed"));
    const result = await signIn(values);
    expect(result.ok).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    expect(
      store.get("avuny.session-replacement-pending"),
    ).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("ambiguous failure with undelivered compensation leaves the marker", async () => {
    store.set("avuny.session-generation", "1200");
    setAccessToken("token-alice");
    const fetchImpl = vi
      .fn()
      .mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchImpl);
    request.mockRejectedValue(new TypeError("network failed"));
    const result = await signIn(values);
    expect(result.ok).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    // Marker stays (no expiry): refresh stays fail-closed.
    expect(
      store.get("avuny.session-replacement-pending"),
    ).toBeDefined();
    store.delete("avuny.session-replacement-pending");
    vi.unstubAllGlobals();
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

  it("epoch write fails after server success: compensating sign-out revokes the replacement cookie", async () => {
    // Advisory gate 8219134519 finding 1: probe succeeds, the
    // credential request succeeds (server sets the replacement
    // refresh cookie), then the generation-key write throws.
    // Other tabs stay on the old epoch, so the replacement
    // session must be revoked before the lock releases, or a
    // stale tab's 401 would refresh with the replacement cookie.
    store.set("avuny.session-generation", "2500");
    let failGenerationWrite = false;
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (failGenerationWrite && k === "avuny.session-generation") {
          throw new Error("quota");
        }
        store.set(k, v);
      },
      removeItem: (k: string) => void store.delete(k),
    });
    const fetchImpl = vi.fn(
      async () => new Response("true", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchImpl);
    request.mockImplementation(async () => {
      // Storage becomes unwritable after the probe, during the
      // credential request.
      failGenerationWrite = true;
      return {
        accessToken: "token-bob",
        accessTokenExpiresAt: "2026-12-23T06:00:00Z",
        identityId: "id-bob",
        sessionId: "session-bob",
      } as never;
    });
    const result = await signIn(values);
    expect(result.ok).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/auth/sign-out");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    // No Authorization header: the refresh cookie itself is the
    // credential, so the replacement session is the one revoked.
    expect(
      new Headers(init.headers).has("authorization"),
    ).toBe(false);
    // Plan §4.6 JSON leg + bounded fetch while holding the lock
    // (gate 8219687707 findings 3 and 6).
    expect(new Headers(init.headers).get("content-type")).toBe(
      "application/json",
    );
    expect(init.body).toBe("{}");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    vi.unstubAllGlobals();
  });

  it("compensation undelivered: pending marker stays, other tabs fail closed", async () => {
    // Advisory gate 8219274385 finding 1: epoch write fails and
    // every compensating sign-out is rejected/non-2xx. The
    // pending marker written before the credential request must
    // remain, so other tabs cannot refresh under the old epoch.
    store.set("avuny.session-generation", "2600");
    let failGenerationWrite = false;
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (failGenerationWrite && k === "avuny.session-generation") {
          throw new Error("quota");
        }
        store.set(k, v);
      },
      removeItem: (k: string) => void store.delete(k),
    });
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(new Response("no", { status: 500 }));
    vi.stubGlobal("fetch", fetchImpl);
    request.mockImplementation(async () => {
      failGenerationWrite = true;
      return {
        accessToken: "token-bob",
        accessTokenExpiresAt: "2026-12-23T06:00:00Z",
        identityId: "id-bob",
        sessionId: "session-bob",
      } as never;
    });
    const result = await signIn(values);
    expect(result.ok).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(store.get("avuny.session-generation")).toBe("2600");
    expect(
      store.get("avuny.session-replacement-pending"),
    ).toBeDefined();
    store.delete("avuny.session-replacement-pending");
    vi.unstubAllGlobals();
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
      { signal: expect.any(AbortSignal) },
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

  it("maps REQUEST_TIMEOUT to retryable networkError", async () => {
    // Gate F1 on PR #355, adapter leg: a mutator deadline
    // expiry during sign-in is ambiguous (the server may
    // have replaced the cookie), so compensation runs; the
    // surfaced key is the retryable network copy, not
    // auth.signInFailed.
    setAccessToken("token-alice");
    const fetchImpl = vi.fn(
      async () => new Response("true", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchImpl);
    request.mockRejectedValue(new ApiError({ code: "REQUEST_TIMEOUT" }));
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.networkError",
    });
    // Compensation actually ran (one verified sign-out) and the
    // prior session expired rather than surviving the timeout.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    vi.unstubAllGlobals();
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

describe("cookie writers without Web Locks (fail closed)", () => {
  const stubNoLocks = () => {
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
    return store;
  };

  it("sign-in refuses without Web Locks: retryable, session preserved", async () => {
    // Author disposition 8212572211 of gate 8212051671: no
    // storage fallback. The credential request must not run
    // unserialized; the refusal is retryable and must not
    // expire the existing session.
    stubNoLocks();
    setAccessToken("token-existing");
    request.mockReset();
    await expect(signIn(values)).resolves.toEqual({
      ok: false,
      code: "auth.networkError",
    });
    expect(request).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("token-existing");
    vi.unstubAllGlobals();
  });

  it("sign-up refuses without Web Locks: retryable, session preserved", async () => {
    stubNoLocks();
    setAccessToken("token-existing");
    const mutateAsync = vi.fn(async () => ({
      accessToken: "token-signup",
      identityId: "id-signup",
      sessionId: "session-signup",
    }));
    vi.mocked(useSignUp).mockReturnValue({ mutateAsync } as never);
    const { signUpWithOtp } = useSignUpWithOtp();
    await expect(
      signUpWithOtp({
        email: values.email,
        password: values.password,
        verificationToken: "verification-1",
      }),
    ).resolves.toEqual({ ok: false, code: "auth.networkError" });
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("token-existing");
    vi.unstubAllGlobals();
  });
});

describe("cookie-writer lock wait bound (sign-in/sign-up)", () => {
  // A holder in another tab that never releases: acquisition
  // must time out bounded, map to the retryable host error,
  // never run the credential request, and never expire the
  // existing session.
  const stubStalledLock = () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.stubGlobal("navigator", {
      locks: {
        request: <T>(
          _name: string,
          options: { signal: AbortSignal },
        ): Promise<T> =>
          new Promise<T>((_resolve, reject) => {
            options.signal.addEventListener("abort", () => {
              const error = new Error("aborted");
              error.name = "AbortError";
              reject(error);
            });
          }),
      },
    });
  };

  it("sign-in lock wait times out as retryable, session preserved", async () => {
    stubStalledLock();
    setAccessToken("token-existing");
    request.mockReset();
    vi.useFakeTimers();
    try {
      const pending = signIn(values);
      await vi.advanceTimersByTimeAsync(AUTH_LOCK_WAIT_TIMEOUT_MS);
      await expect(pending).resolves.toEqual({
        ok: false,
        code: "auth.networkError",
      });
    } finally {
      vi.useRealTimers();
    }
    expect(request).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("token-existing");
    vi.unstubAllGlobals();
  });

  it("sign-up lock wait times out as retryable, session preserved", async () => {
    stubStalledLock();
    setAccessToken("token-existing");
    const mutateAsync = vi.fn(async () => ({
      accessToken: "token-signup",
      identityId: "id-signup",
      sessionId: "session-signup",
    }));
    vi.mocked(useSignUp).mockReturnValue({ mutateAsync } as never);
    const { signUpWithOtp } = useSignUpWithOtp();
    vi.useFakeTimers();
    try {
      const pending = signUpWithOtp({
        email: values.email,
        password: values.password,
        verificationToken: "verification-1",
      });
      await vi.advanceTimersByTimeAsync(AUTH_LOCK_WAIT_TIMEOUT_MS);
      await expect(pending).resolves.toEqual({
        ok: false,
        code: "auth.networkError",
      });
    } finally {
      vi.useRealTimers();
    }
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("token-existing");
    vi.unstubAllGlobals();
  });
});
