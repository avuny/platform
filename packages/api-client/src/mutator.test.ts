import { describe, expect, it, vi } from "vitest";
import { ApiError, MAX_RETRY_AFTER_SECONDS, parseRetryAfter } from "./errors.js";
import { createFetchMutator } from "./mutator.js";

const jsonResponse = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json", ...headers },
  });

describe("createFetchMutator", () => {
  it("joins baseUrl, injects token + locale, serialises data + params", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const mutator = createFetchMutator({
      baseUrl: "/api/", getAccessToken: () => "tok", getLocale: () => "ar",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await mutator({ url: "/auth/sign-in", method: "POST", params: { next: "/x", skip: undefined }, data: { a: 1 } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/auth/sign-in?next=%2Fx");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer tok");
    expect(headers.get("accept-language")).toBe("ar");
    expect(headers.get("content-type")).toBe("application/json");
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
  });

  it("orval string+init shape: url string, method/headers/body in init", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ identityId: "i", sessionId: "s" }));
    const mutator = createFetchMutator({
      baseUrl: "/api", getAccessToken: () => "tok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await mutator("/auth/me", { method: "GET" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/auth/me");
    expect(init.method).toBe("GET");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer tok");
  });

  it("returns a domain { success: true } body intact, throws ApiError on error wire shape", async () => {
    const ok = createFetchMutator({
      baseUrl: "/api",
      fetchImpl: (async () =>
        jsonResponse({ success: true, data: { id: 1 } })) as typeof fetch,
    });
    // No success-sniffing unwrap (#285): body is the payload as sent.
    await expect(ok({ url: "/things" })).resolves.toEqual({
      success: true, data: { id: 1 },
    });

    const bad = createFetchMutator({
      baseUrl: "/api",
      fetchImpl: (async () =>
        jsonResponse({ error: "UNAUTHENTICATED", messageKey: "auth:errors.UNAUTHENTICATED", msg: "x" }, 401)) as typeof fetch,
    });
    await expect(bad({ url: "/auth/me" })).rejects.toMatchObject({
      code: "UNAUTHENTICATED", messageKey: "auth:errors.UNAUTHENTICATED", status: 401,
    });
  });

  it("surfaces Retry-After on ApiError: seconds, HTTP-date, invalid ignored", async () => {
    const limited = (headers: Record<string, string>) =>
      createFetchMutator({
        baseUrl: "/api",
        fetchImpl: (async () =>
          jsonResponse({ error: "RATE_LIMITED" }, 429, headers)) as typeof fetch,
      });
    await expect(
      limited({ "retry-after": "30" })({ url: "/x" }),
    ).rejects.toMatchObject({ status: 429, retryAfterSeconds: 30 });

    const at = new Date(Date.now() + 90_000).toUTCString();
    const dated = await limited({ "retry-after": at })({ url: "/x" }).catch(
      (e: unknown) => e,
    );
    expect(dated).toBeInstanceOf(ApiError);
    expect((dated as ApiError).retryAfterSeconds).toBeGreaterThanOrEqual(88);
    expect((dated as ApiError).retryAfterSeconds).toBeLessThanOrEqual(90);

    const invalid = await limited({ "retry-after": "soon" })({
      url: "/x",
    }).catch((e: unknown) => e);
    expect(invalid).toBeInstanceOf(ApiError);
    expect((invalid as ApiError).retryAfterSeconds).toBeUndefined();
  });

  it("parseRetryAfter rejects malformed-but-parseable dates, clamps oversized values", () => {
    const now = Date.UTC(2026, 11, 28, 8);
    // Date.parse would accept these; they are not HTTP-dates.
    expect(parseRetryAfter("-1", now)).toBeUndefined();
    expect(parseRetryAfter("2026-12-29", now)).toBeUndefined();
    expect(parseRetryAfter("", now)).toBeUndefined();
    expect(parseRetryAfter(null, now)).toBeUndefined();
    // Valid IMF-fixdate still parses; past date clamps to 0.
    expect(parseRetryAfter("Mon, 28 Dec 2026 08:01:30 GMT", now)).toBe(90);
    expect(parseRetryAfter("Mon, 28 Dec 2026 07:00:00 GMT", now)).toBe(0);
    // Oversized delta-seconds clamp exactly, never Infinity/rounded.
    expect(parseRetryAfter("9007199254740993", now)).toBe(
      MAX_RETRY_AFTER_SECONDS,
    );
    expect(parseRetryAfter("9".repeat(400), now)).toBe(
      MAX_RETRY_AFTER_SECONDS,
    );
    expect(parseRetryAfter(String(MAX_RETRY_AFTER_SECONDS), now)).toBe(
      MAX_RETRY_AFTER_SECONDS,
    );
    // HTTP-date semantics (advisory 8146919043): asctime is UTC in
    // every host timezone, impossible dates are ignored, and the
    // RFC 850 two-digit year 50 denotes 2050 from 2026 (cap applies).
    expect(parseRetryAfter("Mon Dec 28 08:01:30 2026", now)).toBe(90);
    expect(
      parseRetryAfter("Mon, 30 Feb 2026 08:01:30 GMT", now),
    ).toBeUndefined();
    expect(parseRetryAfter("Wednesday, 28-Dec-50 08:01:30 GMT", now)).toBe(
      MAX_RETRY_AFTER_SECONDS,
    );
    expect(parseRetryAfter("Monday, 28-Dec-26 08:01:30 GMT", now)).toBe(90);
    // Exact 50-calendar-year boundary stays future (cap); one second
    // beyond it reinterprets to the past century (clamps to 0).
    expect(parseRetryAfter("Monday, 28-Dec-76 08:00:00 GMT", now)).toBe(
      MAX_RETRY_AFTER_SECONDS,
    );
    // +1s reinterprets to 1976, whose 28 Dec is a Tuesday: the
    // Tuesday token proves the pivot (past date clamps to 0), the
    // Monday token contradicts the resolved year and is ignored.
    expect(parseRetryAfter("Tuesday, 28-Dec-76 08:00:01 GMT", now)).toBe(0);
    expect(
      parseRetryAfter("Monday, 28-Dec-76 08:00:01 GMT", now),
    ).toBeUndefined();
    // Weekday tokens are enumerated grammar, not any title-case word.
    expect(
      parseRetryAfter("Xyz, 28 Dec 2026 08:01:30 GMT", now),
    ).toBeUndefined();
    expect(
      parseRetryAfter("Funday, 28-Dec-26 08:01:30 GMT", now),
    ).toBeUndefined();
    expect(parseRetryAfter("Xyz Dec 28 08:01:30 2026", now)).toBeUndefined();
    // A weekday contradicting the calendar date is invalid in all
    // three forms (28 Dec 2026 is a Monday), not honoured.
    expect(
      parseRetryAfter("Tue, 28 Dec 2026 08:01:30 GMT", now),
    ).toBeUndefined();
    expect(
      parseRetryAfter("Tuesday, 28-Dec-26 08:01:30 GMT", now),
    ).toBeUndefined();
    expect(parseRetryAfter("Tue Dec 28 08:01:30 2026", now)).toBeUndefined();
    // Leap second 23:59:60 is valid (gate 8150199451): weekday/date
    // validate against 28 Dec (Monday), instant is next midnight.
    // 08:00 -> next midnight is 16h = 57,600s.
    expect(parseRetryAfter("Mon, 28 Dec 2026 23:59:60 GMT", now)).toBe(
      57_600,
    );
    expect(
      parseRetryAfter("Tue, 28 Dec 2026 23:59:60 GMT", now),
    ).toBeUndefined();
    // :60 anywhere else is not a leap second and is ignored.
    expect(
      parseRetryAfter("Mon, 28 Dec 2026 08:00:60 GMT", now),
    ).toBeUndefined();
    expect(
      parseRetryAfter("Mon, 28 Dec 2026 23:58:60 GMT", now),
    ).toBeUndefined();
  });

  it("host headers ride every request; caller-supplied headers win", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const mutator = createFetchMutator({
      baseUrl: "/api",
      hostHeaders: { "x-client-platform": "mobile" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await mutator({ url: "/auth/sign-in", method: "POST", data: {} });
    await mutator("/auth/sign-in", {
      method: "POST",
      headers: { "x-client-platform": "web" },
      body: "{}",
    });
    const first = new Headers(
      (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers,
    );
    const second = new Headers(
      (fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].headers,
    );
    expect(first.get("x-client-platform")).toBe("mobile");
    // The host default never overrides a caller-supplied header.
    expect(second.get("x-client-platform")).toBe("web");
  });

  it("hung request settles as REQUEST_TIMEOUT at the deadline", async () => {
    const fetchImpl = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            const abort = new Error("aborted");
            abort.name = "AbortError";
            reject(abort);
          });
        }),
    );
    const mutator = createFetchMutator({
      baseUrl: "/api",
      timeoutMs: 10,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/auth/sign-in", method: "POST", data: {} }))
      .rejects.toMatchObject({ code: "REQUEST_TIMEOUT" });
    // A bounded signal is always handed to fetch, caller signal or not.
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("caller abort still passes through, never as REQUEST_TIMEOUT", async () => {
    const caller = new AbortController();
    const fetchImpl = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            const abort = new Error("aborted");
            abort.name = "AbortError";
            reject(abort);
          });
        }),
    );
    const mutator = createFetchMutator({
      baseUrl: "/api",
      timeoutMs: 60_000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const pending = mutator({ url: "/x", signal: caller.signal });
    caller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("network failure is NETWORK_ERROR; abort passes through; 204 is undefined", async () => {
    const down = createFetchMutator({
      baseUrl: "/api",
      fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch,
    });
    await expect(down({ url: "/x" })).rejects.toBeInstanceOf(ApiError);
    await expect(down({ url: "/x" })).rejects.toMatchObject({ code: "NETWORK_ERROR" });

    const abort = new Error("aborted"); abort.name = "AbortError";
    const aborted = createFetchMutator({
      baseUrl: "/api",
      fetchImpl: (async () => { throw abort; }) as typeof fetch,
    });
    await expect(aborted({ url: "/x" })).rejects.toBe(abort);

    const empty = createFetchMutator({
      baseUrl: "/api",
      fetchImpl: (async () => new Response(null, { status: 204 })) as typeof fetch,
    });
    await expect(empty({ url: "/x", method: "DELETE" })).resolves.toBeUndefined();
  });
});

describe("createFetchMutator session refresh (#50)", () => {
  const unauthenticated = () =>
    jsonResponse(
      { error: "UNAUTHENTICATED", messageKey: "auth:errors.UNAUTHENTICATED" },
      401,
    );

  it("401 refreshes once and replays with the new token", async () => {
    let token = "old";
    const seen: (string | null)[] = [];
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      seen.push(new Headers(init.headers).get("authorization"));
      return seen.length === 1 ? unauthenticated() : jsonResponse({ id: "me" });
    });
    const refreshSession = vi.fn(async () => {
      token = "new";
      return true;
    });
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => token,
      refreshSession,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/auth/me" })).resolves.toEqual({ id: "me" });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["Bearer old", "Bearer new"]);
  });

  it("concurrent 401s share one refresh; failure expires once, original 401 throws", async () => {
    const fetchImpl = vi.fn(async () => unauthenticated());
    let release!: (ok: boolean) => void;
    const refreshSession = vi.fn(
      () => new Promise<boolean>((resolve) => { release = resolve; }),
    );
    const onSessionExpired = vi.fn();
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => "old",
      refreshSession,
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const first = mutator({ url: "/auth/me" });
    const second = mutator({ url: "/auth/sessions" });
    // Let both attempts land on 401 and join the single refresh.
    await vi.waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
    release(false);
    await expect(first).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    await expect(second).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it("never refreshes for credential endpoints or caller-authorised requests", async () => {
    const refreshSession = vi.fn(async () => true);
    const fetchImpl = vi.fn(async () => unauthenticated());
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => "old",
      refreshSession,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(
      mutator({ url: "/auth/sign-in", method: "POST", data: { email: "a@b.c" } }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      mutator({ url: "/auth/refresh", method: "POST" }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      mutator("/auth/me", { headers: { authorization: "Bearer caller" } }),
    ).rejects.toMatchObject({ status: 401 });
    expect(refreshSession).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("a second 401 after replay does not refresh again and expires the session", async () => {
    let token = "old";
    const onSessionExpired = vi.fn(() => {
      token = null as unknown as string;
    });
    const fetchImpl = vi.fn(async () => unauthenticated());
    const refreshSession = vi.fn(async () => {
      token = "new";
      return true;
    });
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => token,
      refreshSession,
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/auth/me" })).rejects.toMatchObject({ status: 401 });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(token).toBeNull();
  });
  it("passes the request's expected generation to the host refresh", async () => {
    // Gate 8210527481 finding 2: the host queues behind a
    // cross-tab cookie lock, so it needs the generation this
    // request started in to re-check after lock acquisition —
    // reading the generation only inside the lock would refresh
    // a replacement identity queued ahead of it.
    let token = "token-a";
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      return calls === 1 ? unauthenticated() : jsonResponse({ id: "me" });
    });
    const refreshSession = vi.fn(async () => {
      token = "token-a-refreshed";
      return "refreshed" as const;
    });
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => token,
      getSessionGeneration: () => 7,
      refreshSession,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/things" })).resolves.toEqual({ id: "me" });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(refreshSession).toHaveBeenCalledWith(7);
  });

  it("never replays under a different session generation (account switch)", async () => {
    let token = "token-a";
    let generation = 1;
    let resolveFirst!: (r: Response) => void;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const refreshSession = vi.fn(async () => true);
    const onSessionExpired = vi.fn();
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => token,
      getSessionGeneration: () => generation,
      refreshSession,
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const pending = mutator({ url: "/things", method: "POST", data: { x: 1 } });
    // Account switch while A's request is in flight, then A's 401 lands.
    token = "token-b";
    generation = 2;
    resolveFirst(unauthenticated());
    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(refreshSession).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("snapshot binds token+generation atomically: stale tab never tags old token with replacement generation", async () => {
    // Gate 8218407463 finding 1: separate getters would read
    // Alice's token then Bob's generation (8 -> 9 in another
    // tab, storage event not yet fired) and refresh/replay as
    // Bob. The snapshot drops the stale token and stays tagged
    // with the dead generation.
    const fetchImpl = vi.fn(async () => unauthenticated());
    const refreshSession = vi.fn(async () => true);
    const onSessionExpired = vi.fn();
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => "token-alice",
      getSessionGeneration: () => 9,
      getSessionSnapshot: () => ({ token: null, generation: 8 }),
      refreshSession,
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/things" })).rejects.toMatchObject({
      status: 401,
    });
    const sent = (fetchImpl.mock.calls[0] as unknown[])[1] as {
      headers: Headers;
    };
    expect(sent.headers.has("authorization")).toBe(false);
    expect(refreshSession).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("request captured before pending marker is fenced when marker appears", async () => {
    // Advisory gate 8219500989 finding 1: snapshot generation
    // moves numeric -> pending-* while the request is in
    // flight; its 401 must not refresh with the replacement
    // cookie even though the numeric generation never changed.
    let snapshot = { token: "token-alice", generation: 8 as number | string };
    let resolveFirst!: (r: Response) => void;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const refreshSession = vi.fn(async () => true);
    const onSessionExpired = vi.fn();
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => snapshot.token,
      getSessionGeneration: () => 8,
      getSessionSnapshot: () => snapshot,
      refreshSession,
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const pending = mutator({ url: "/things" });
    snapshot = { token: "token-alice", generation: "pending-999" };
    resolveFirst(unauthenticated());
    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(refreshSession).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("refresh is code-gated: non-UNAUTHENTICATED 401 neither refreshes nor expires", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: "REFRESH_TOKEN_REUSED" }, 401),
    );
    const refreshSession = vi.fn(async () => true);
    const onSessionExpired = vi.fn();
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => "old",
      refreshSession,
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/things" })).rejects.toMatchObject({ status: 401 });
    expect(refreshSession).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("stale refresh completion neither overwrites nor expires the new session", async () => {
    for (const refreshResult of [true, false]) {
      let token = "token-a";
      let generation = 1;
      let resolveRefresh!: (v: boolean) => void;
      const fetchImpl = vi.fn(async () => unauthenticated());
      const refreshSession = vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            resolveRefresh = resolve;
          }),
      );
      const onSessionExpired = vi.fn(() => {
        token = null as unknown as string;
      });
      const mutator = createFetchMutator({
        baseUrl: "/api",
        getAccessToken: () => token,
        getSessionGeneration: () => generation,
        refreshSession,
        onSessionExpired,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const pending = mutator({ url: "/things" });
      await vi.waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
      // Switch to B while A's refresh is pending, then it completes.
      token = "token-b";
      generation = 2;
      resolveRefresh(refreshResult);
      await expect(pending).rejects.toMatchObject({ status: 401 });
      expect(token).toBe("token-b");
      expect(onSessionExpired).not.toHaveBeenCalled();
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("pre-write session check fails tokenless writes locally", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => null,
      requireSessionForWrites: true,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(
      mutator({ url: "/things", method: "POST", data: { x: 1 } }),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    expect(fetchImpl).not.toHaveBeenCalled();
    await expect(mutator({ url: "/things" })).resolves.toEqual({ ok: true });
  });

  it("terminal replay 401 with a non-canonical code does not expire the session", async () => {
    let token = "old";
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      return calls === 1
        ? unauthenticated()
        : jsonResponse({ error: "REFRESH_TOKEN_REUSED" }, 401);
    });
    const refreshSession = vi.fn(async () => {
      token = "new";
      return true;
    });
    const onSessionExpired = vi.fn();
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => token,
      refreshSession,
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/things" })).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(token).toBe("new");
  });

  it("transient refresh failure preserves the session, never replays, surfaces NETWORK_ERROR", async () => {
    // Gate 8205178719 finding 1: refresh 503/403/network/timeout is
    // infrastructure failure, not an expired session. The host
    // reports "transient" (or throws); the mutator must not expire
    // the session or replay, and must not surface the original 401
    // (hosts read that as session-expired).
    for (const refreshSession of [
      vi.fn(async () => "transient" as const),
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    ]) {
      let token: string | null = "old";
      const onSessionExpired = vi.fn(() => {
        token = null;
      });
      const fetchImpl = vi.fn(async () => unauthenticated());
      const mutator = createFetchMutator({
        baseUrl: "/api",
        getAccessToken: () => token,
        refreshSession,
        onSessionExpired,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      await expect(mutator({ url: "/auth/me" })).rejects.toMatchObject({
        code: "NETWORK_ERROR",
      });
      expect(onSessionExpired).not.toHaveBeenCalled();
      expect(token).toBe("old");
      // Original attempt only: no replay without a fresh token.
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("confirmed-expired refresh outcome expires once and keeps the original 401", async () => {
    let token: string | null = "old";
    const onSessionExpired = vi.fn(() => {
      token = null;
    });
    const fetchImpl = vi.fn(async () => unauthenticated());
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => token,
      refreshSession: vi.fn(async () => "expired" as const),
      onSessionExpired,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(mutator({ url: "/auth/me" })).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      status: 401,
    });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(token).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("mutations carry X-Requested-With, reads do not", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const mutator = createFetchMutator({
      baseUrl: "/api",
      getAccessToken: () => "tok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await mutator({ url: "/things", method: "POST", data: { x: 1 } });
    await mutator({ url: "/things" });
    const [, writeInit] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const [, readInit] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(new Headers(writeInit.headers).get("x-requested-with")).toBe(
      "XMLHttpRequest",
    );
    expect(new Headers(readInit.headers).has("x-requested-with")).toBe(false);
  });
});
