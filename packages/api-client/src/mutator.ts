// Fetch mutator for Orval-generated clients. Named divergence from
// books' axios customInstance (coordinator ruling, Fleet Sync #6
// 2026-12-23): erp-web has no axios and fetch serves web + React
// Native hosts from one implementation. Hosts inject base URL,
// token provider and locale; screens never see this module — only
// a surface's *-api.ts wrappers import the generated client.
//
// Session integration (#50, auth/app-shell first): the host may
// inject `refreshSession`, which calls the refresh endpoint through
// its own storage (cookie on web, SecureStore token on mobile) and
// reports the outcome (see SessionRefreshOutcome). On a canonical
// expired-session 401 the mutator refreshes once (single-flight
// across concurrent requests) and replays the original request
// once with the new token. Only a confirmed-invalid refresh
// expires the session; a transient refresh failure (5xx,
// security-header 403, network, timeout) preserves the local
// session, never replays,
// and surfaces a retryable NETWORK_ERROR instead of the original
// 401 (gate 8205178719 finding 1). The mutator never navigates:
// on expiry it calls `onSessionExpired` once per refresh attempt
// and the host owns routing to sign-in.
import { ApiError, parseApiError, parseRetryAfter } from "./errors.js";

/**
 * Outcome of one host refresh attempt:
 * - "refreshed": a fresh access token is readable via
 *   `getAccessToken`; the original request replays once.
 * - "expired": the refresh credential was confirmed invalid or
 *   revoked (canonical refresh 401, or a definitive revocation
 *   code such as ACCOUNT_SUSPENDED); the session expires.
 * - "transient": refresh could not complete for an infrastructure
 *   reason (5xx, security-header 403, network failure, timeout,
 *   malformed success body). The local session is preserved,
 *   nothing replays, and callers receive a retryable
 *   NETWORK_ERROR.
 * Legacy boolean hosts keep working: true = "refreshed",
 * false = "expired". A thrown error is treated as "transient":
 * an exception is not proof the refresh credential is invalid.
 */
export type SessionRefreshOutcome = "refreshed" | "expired" | "transient";

export interface FetchMutatorOptions {
  /** e.g. "/api" same-origin proxy (web) or absolute origin (mobile). */
  baseUrl: string;
  getAccessToken?: () => string | null | undefined;
  getLocale?: () => string | null | undefined;
  /**
   * Host identity headers sent on every request (e.g. mobile's
   * `x-client-platform: mobile`, which the auth routes use to
   * choose body tokens over the web cookie shape). Defaults only:
   * a caller-supplied per-request header always wins and is never
   * overridden by a host header.
   */
  hostHeaders?: Record<string, string>;
  /**
   * Request deadline in ms, covering fetch + body read. A request
   * that outlives it aborts and throws ApiError REQUEST_TIMEOUT
   * (hosts map the code to localised copy, D-0004). Defaults to
   * DEFAULT_REQUEST_TIMEOUT_MS; a non-positive value disables the
   * deadline (named opt-out, never the default).
   */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /**
   * Host-owned session refresh (e.g. POST /auth/refresh). Resolve
   * "refreshed" only after the new access token is readable
   * through `getAccessToken`; "expired" only when the refresh
   * credential is confirmed invalid or revoked; "transient" for
   * infrastructure failures. Never called for
   * credential-establishing endpoints.
   *
   * Receives the generation the triggering request started in
   * (gate 8210527481 finding 2): hosts that queue behind a
   * cross-tab cookie lock must re-check it after acquiring the
   * lock, before sending the refresh request and before
   * installing any token, so a stale request queued behind an
   * account replacement never refreshes or installs the new
   * identity's token. Mismatch resolves "expired" for the stale
   * request only. Hosts without generations may ignore it.
   */
  refreshSession?: (
    expectedGeneration: number | string | undefined,
  ) => Promise<boolean | SessionRefreshOutcome>;
  /**
   * Stable identity of the current host session (e.g. a generation
   * counter bumped on sign-in/sign-up/sign-out, never on refresh).
   * A request is bound to the generation it started in: if the
   * generation changes before its 401 is handled, the request is
   * never refreshed or replayed under the new identity (advisory
   * gate 8202105093). Hosts with account switching must provide it.
   */
  getSessionGeneration?: () => number | string;
  /**
   * Atomic token+generation snapshot, preferred over reading
   * `getAccessToken` and `getSessionGeneration` separately
   * (gate 8218407463 finding 1): separate reads can pair a
   * stale tab's old-identity token with the replacement
   * identity's generation, tagging the request as the new
   * account so its 401 refreshes and replays under it. Hosts
   * with cross-tab identity replacement must provide this; the
   * pair it returns is the only token/generation a request is
   * ever bound to.
   */
  getSessionSnapshot?: () => {
    token: string | null | undefined;
    generation: number | string | undefined;
  };
  /**
   * Pre-write session check (frontend-standards): when true, a
   * mutating request with no access token (and no caller-supplied
   * Authorization, non-credential path) fails locally with
   * UNAUTHENTICATED instead of reaching the network tokenless.
   */
  requireSessionForWrites?: boolean;
  /**
   * Called once per confirmed-expired refresh attempt (not per
   * queued request, never for transient failures) so the host can
   * clear session state and route to sign-in. The original 401
   * still throws to every caller.
   */
  onSessionExpired?: () => void;
}

export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

/** Orval passes either (url, RequestInit) or one config object. */
export interface MutatorRequestConfig {
  url: string;
  method?: string;
  params?: Record<string, unknown>;
  data?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

const joinUrl = (base: string, url: string): string =>
  /^https?:\/\//.test(url)
    ? url
    : `${base.replace(/\/$/, "")}/${url.replace(/^\//, "")}`;

function withParams(url: string, params?: Record<string, unknown>): string {
  if (!params) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) value.forEach((v) => search.append(key, String(v)));
    else search.append(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${url}${url.includes("?") ? "&" : "?"}${qs}` : url;
}

/**
 * A 401 from these endpoints means the credentials themselves were
 * rejected (or, for refresh, that there is nothing to refresh with);
 * refreshing and replaying would resend credentials or loop.
 * Session-reading endpoints (/auth/me, /auth/sessions, password
 * change) are deliberately not listed: their 401 is exactly the
 * expired-access-token case refresh exists for.
 */
const CREDENTIAL_PATHS = [
  "/auth/sign-in",
  "/auth/sign-up",
  "/auth/send-otp",
  "/auth/verify-otp",
  "/auth/refresh",
] as const;

function isCredentialPath(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0].replace(/\/$/, "");
  return CREDENTIAL_PATHS.some(
    (suffix) => path === suffix || path.endsWith(suffix),
  );
}

export function createFetchMutator(options: FetchMutatorOptions) {
  // Resolve the global fetch lazily so a host/test replacing
  // globalThis.fetch after import is honoured (dev, #179).
  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  // Single-flight refresh: concurrent 401s share one attempt, and
  // `onSessionExpired` fires once for that attempt, not per caller.
  const expireSession = (): void => {
    try {
      options.onSessionExpired?.();
    } catch {
      // Host routing must never mask the original 401.
    }
  };

  // Refresh is single-flight per session generation and serialized
  // across generations: a request from a replaced session never
  // joins, overwrites or expires the new session, and two refresh
  // round-trips never present the cookie concurrently.
  let refreshInFlight: {
    generation: number | string | undefined;
    promise: Promise<SessionRefreshOutcome>;
  } | null = null;
  let refreshTail: Promise<unknown> = Promise.resolve();

  const generationCurrent = (
    generation: number | string | undefined,
  ): boolean =>
    generation === undefined ||
    options.getSessionGeneration?.() === generation;

  const refreshOnce = (
    generation: number | string | undefined,
  ): Promise<SessionRefreshOutcome> => {
    if (refreshInFlight && refreshInFlight.generation === generation) {
      return refreshInFlight.promise;
    }
    const promise = refreshTail.then(
      async (): Promise<SessionRefreshOutcome> => {
        // Session replaced while queued: do not present the new
        // session's credential for the old session's request. The
        // old request keeps its original 401; the new session is
        // never expired by it.
        if (!generationCurrent(generation)) return "expired";
        let outcome: SessionRefreshOutcome;
        try {
          const result = await options.refreshSession?.(generation);
          outcome =
            result === true || result === "refreshed"
              ? "refreshed"
              : result === "transient"
                ? "transient"
                : "expired";
        } catch {
          // A thrown refresh (network, abort, lock wait) proves
          // nothing about the credential: transient, never expiry.
          outcome = "transient";
        }
        if (outcome === "expired" && generationCurrent(generation)) {
          expireSession();
        }
        return outcome;
      },
    );
    refreshTail = promise.catch(() => undefined);
    refreshInFlight = { generation, promise };
    void promise.then(() => {
      if (refreshInFlight?.promise === promise) refreshInFlight = null;
    });
    return promise;
  };

  return async function customInstance<T>(
    configOrUrl: MutatorRequestConfig | string,
    init: RequestInit = {},
  ): Promise<T> {
    const config: MutatorRequestConfig =
      typeof configOrUrl === "string"
        ? { url: configOrUrl, method: init.method, signal: init.signal ?? undefined }
        : configOrUrl;
    const signal = config.signal ?? init.signal ?? undefined;
    // A caller-supplied Authorization header is the caller's own
    // credential; refreshing the host session must not rewrite it.
    const callerAuthorised = new Headers(config.headers).has("authorization") ||
      new Headers(init.headers).has("authorization");
    // Only replayable bodies may be resent after a refresh: JSON
    // `data` re-serialises, a string body replays verbatim. Streams
    // and other BodyInit shapes are consumed by the first attempt.
    const replayable =
      init.body === undefined || init.body === null ||
      typeof init.body === "string";

    const attempt = async (): Promise<{ response: Response; text: string; token: string | null | undefined; generation: number | string | undefined }> => {
      const headers = new Headers(config.headers);
      for (const [k, v] of new Headers(init.headers)) headers.set(k, v);
      // Host identity defaults (dev, #179): never override caller.
      for (const [k, v] of Object.entries(options.hostHeaders ?? {})) {
        if (!headers.has(k)) headers.set(k, v);
      }
      const snapshot = options.getSessionSnapshot?.();
      const token = snapshot ? snapshot.token : options.getAccessToken?.();
      const generation = snapshot
        ? snapshot.generation
        : options.getSessionGeneration?.();
      if (token && !headers.has("authorization")) {
        headers.set("authorization", `Bearer ${token}`);
      }
      // CSRF hardening (frontend-standards): every mutation
      // carries X-Requested-With, not only refresh.
      const attemptMethod = (
        config.method ?? init.method ?? "GET"
      ).toUpperCase();
      if (
        !["GET", "HEAD", "OPTIONS"].includes(attemptMethod) &&
        !headers.has("x-requested-with")
      ) {
        headers.set("x-requested-with", "XMLHttpRequest");
      }
      const locale = options.getLocale?.();
      if (locale && !headers.has("accept-language")) {
        headers.set("accept-language", locale);
      }
      const hasBody = config.data !== undefined || init.body !== undefined;
      if (hasBody && !headers.has("content-type")) {
        headers.set("content-type", "application/json");
      }
      // Bounded deadline per attempt (dev gate F7, #179), covering
      // fetch + body read: compose the caller's signal with a
      // timeout so a hung attempt (first or replay) settles as
      // REQUEST_TIMEOUT; a caller abort passes through as
      // AbortError, never as a timeout. Body is read here so the
      // 401 code check and error parser share one read.
      const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
      const deadline = new AbortController();
      let timedOut = false;
      const onCallerAbort = () => deadline.abort(signal?.reason);
      if (signal?.aborted) onCallerAbort();
      else signal?.addEventListener("abort", onCallerAbort, { once: true });
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              deadline.abort();
            }, timeoutMs)
          : undefined;
      try {
        const response = await fetchImpl(
          withParams(joinUrl(options.baseUrl, config.url), config.params),
          {
            ...init,
            method: config.method ?? init.method ?? "GET",
            headers,
            signal: deadline.signal,
            body:
              init.body ??
              (config.data === undefined ? undefined : JSON.stringify(config.data)),
          },
        );
        const text = response.status === 204 ? "" : await response.text();
        return { response, text, token, generation };
      } catch (cause) {
        if (timedOut) throw new ApiError({ code: "REQUEST_TIMEOUT" });
        if (cause instanceof Error && cause.name === "AbortError") throw cause;
        throw new ApiError({ code: "NETWORK_ERROR" });
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        signal?.removeEventListener("abort", onCallerAbort);
      }
    };

    const method = (config.method ?? init.method ?? "GET").toUpperCase();
    if (
      options.requireSessionForWrites &&
      !["GET", "HEAD", "OPTIONS"].includes(method) &&
      !callerAuthorised &&
      !isCredentialPath(config.url) &&
      !(options.getSessionSnapshot ? options.getSessionSnapshot().token : options.getAccessToken?.())
    ) {
      throw new ApiError({ code: "UNAUTHENTICATED", status: 401 });
    }

    const firstAttempt = await attempt();
    let { response, text } = firstAttempt;
    const attemptedToken = firstAttempt.token;

    // Code-gated refresh (frontend-standards): only the canonical
    // expired-session code refreshes. Other 401 codes (invalid
    // credentials, refresh reuse, ...) surface as-is, without a
    // refresh round-trip or session expiry. The body was read
    // once in attempt(), so the same text reaches the parser.
    const isExpiredSession = async (): Promise<boolean> => {
      try {
        const body: unknown = text ? JSON.parse(text) : undefined;
        if (body && typeof body === "object") {
          const record = body as Record<string, unknown>;
          return (record.error ?? record.code) === "UNAUTHENTICATED";
        }
      } catch {
        // Non-JSON 401: not the canonical code, do not refresh.
      }
      return false;
    };
    const sameSession = (): boolean =>
      firstAttempt.generation === undefined ||
      // Snapshot hosts: compare against the snapshot generation,
      // not the bare counter, so a request captured before a
      // pending identity replacement is fenced when the marker
      // appears (advisory gate 8219500989 finding 1).
      (options.getSessionSnapshot
        ? options.getSessionSnapshot().generation
        : options.getSessionGeneration?.()) === firstAttempt.generation;
    // Host convention: a generation string prefixed "unavailable-"
    // means the shared epoch cannot be read; refresh/replay stay
    // disabled but the local session still expires on canonical 401.
    const generationUnavailable = (): boolean =>
      typeof firstAttempt.generation === "string" &&
      firstAttempt.generation.startsWith("unavailable-");

    if (
      response.status === 401 &&
      options.refreshSession &&
      !callerAuthorised &&
      replayable &&
      !isCredentialPath(config.url) &&
      !signal?.aborted &&
      (await isExpiredSession()) &&
      (sameSession() || generationUnavailable())
    ) {
      if (generationUnavailable()) {
        expireSession();
      } else {
      // Another request may already have refreshed while this one
      // was in flight: a changed token in the SAME session
      // generation means retry directly, without a second refresh
      // round-trip. A changed generation is an account switch,
      // never a refresh (sameSession above already refused it).
      const currentToken = options.getSessionSnapshot
        ? options.getSessionSnapshot().token
        : options.getAccessToken?.();
      const outcome: SessionRefreshOutcome =
        currentToken && currentToken !== attemptedToken
          ? "refreshed"
          : await refreshOnce(firstAttempt.generation);
      if (outcome === "transient" && sameSession()) {
        // Refresh infrastructure failed: preserve the session and
        // surface a retryable error, not the original 401 (which
        // hosts read as session-expired). No replay: the request
        // was never authorised under a fresh token.
        throw new ApiError({ code: "NETWORK_ERROR" });
      }
      if (outcome === "refreshed" && !signal?.aborted && sameSession()) {
        // 401 body already read in attempt(); re-check generation
        // immediately before replay: never replay under a
        // replacement identity.
        if (!sameSession()) {
          throw new ApiError({ code: "UNAUTHENTICATED", status: 401 });
        }
        ({ response, text } = await attempt());
        // Terminal 401: the fresh token was also rejected (e.g.
        // session revoked between refresh and replay). Clear the
        // host session instead of leaving it marked present; no
        // second refresh (advisory gate 8201842576).
        if (
          response.status === 401 &&
          (await isExpiredSession()) &&
          sameSession()
        ) {
          expireSession();
        }
      }
      }
    }

    if (response.status === 204) return undefined as T;
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    if (!response.ok) {
      throw parseApiError(
        body,
        response.status,
        parseRetryAfter(response.headers.get("retry-after")),
      );
    }
    // No success-sniffing unwrap (#285): the wire body is returned
    // intact even when it carries `success: true`; error shapes are
    // decided by HTTP status above, never by body sniffing. (Orval
    // full-response wrapper types are the generated client's own
    // contract — the host adapter handles both shapes.)
    return body as T;
  };
}
