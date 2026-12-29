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
// resolves true only when a fresh access token is available via
// `getAccessToken`. On a 401 the mutator refreshes once
// (single-flight across concurrent requests) and replays the
// original request once with the new token. The mutator never
// navigates: when refresh fails it calls `onSessionExpired` once
// per refresh attempt and the host owns routing to sign-in.
import { ApiError, parseApiError, parseRetryAfter } from "./errors.js";

export interface FetchMutatorOptions {
  /** e.g. "/api" same-origin proxy (web) or absolute origin (mobile). */
  baseUrl: string;
  getAccessToken?: () => string | null | undefined;
  getLocale?: () => string | null | undefined;
  fetchImpl?: typeof fetch;
  /**
   * Host-owned session refresh (e.g. POST /auth/refresh). Resolve
   * true only after the new access token is readable through
   * `getAccessToken`; resolve false or throw when the session is
   * gone. Never called for credential-establishing endpoints.
   */
  refreshSession?: () => Promise<boolean>;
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
   * Pre-write session check (frontend-standards): when true, a
   * mutating request with no access token (and no caller-supplied
   * Authorization, non-credential path) fails locally with
   * UNAUTHENTICATED instead of reaching the network tokenless.
   */
  requireSessionForWrites?: boolean;
  /**
   * Called once per failed refresh attempt (not per queued
   * request) so the host can clear session state and route to
   * sign-in. The original 401 still throws to every caller.
   */
  onSessionExpired?: () => void;
}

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
  const fetchImpl = options.fetchImpl ?? fetch;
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
    promise: Promise<boolean>;
  } | null = null;
  let refreshTail: Promise<unknown> = Promise.resolve();

  const generationCurrent = (
    generation: number | string | undefined,
  ): boolean =>
    generation === undefined ||
    options.getSessionGeneration?.() === generation;

  const refreshOnce = (
    generation: number | string | undefined,
  ): Promise<boolean> => {
    if (refreshInFlight && refreshInFlight.generation === generation) {
      return refreshInFlight.promise;
    }
    const promise = refreshTail.then(async () => {
      // Session replaced while queued: do not present the new
      // session's credential for the old session's request.
      if (!generationCurrent(generation)) return false;
      let refreshed = false;
      try {
        refreshed = (await options.refreshSession?.()) === true;
      } catch {
        refreshed = false;
      }
      if (!refreshed && generationCurrent(generation)) expireSession();
      return refreshed;
    });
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

    const attempt = async (): Promise<{ response: Response; token: string | null | undefined; generation: number | string | undefined }> => {
      const headers = new Headers(config.headers);
      for (const [k, v] of new Headers(init.headers)) headers.set(k, v);
      const token = options.getAccessToken?.();
      const generation = options.getSessionGeneration?.();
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
      try {
        const response = await fetchImpl(
          withParams(joinUrl(options.baseUrl, config.url), config.params),
          {
            ...init,
            method: config.method ?? init.method ?? "GET",
            headers,
            signal,
            body:
              init.body ??
              (config.data === undefined ? undefined : JSON.stringify(config.data)),
          },
        );
        return { response, token, generation };
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") throw cause;
        throw new ApiError({ code: "NETWORK_ERROR" });
      }
    };

    const method = (config.method ?? init.method ?? "GET").toUpperCase();
    if (
      options.requireSessionForWrites &&
      !["GET", "HEAD", "OPTIONS"].includes(method) &&
      !callerAuthorised &&
      !isCredentialPath(config.url) &&
      !options.getAccessToken?.()
    ) {
      throw new ApiError({ code: "UNAUTHENTICATED", status: 401 });
    }

    const firstAttempt = await attempt();
    let { response } = firstAttempt;
    const attemptedToken = firstAttempt.token;

    // Code-gated refresh (frontend-standards): only the canonical
    // expired-session code refreshes. Other 401 codes (invalid
    // credentials, refresh reuse, ...) surface as-is, without a
    // refresh round-trip or session expiry. Read a clone so the
    // original body still reaches the error parser below.
    const isExpiredSession = async (): Promise<boolean> => {
      try {
        const body: unknown = await response.clone().json();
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
      options.getSessionGeneration?.() === firstAttempt.generation;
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
      const currentToken = options.getAccessToken?.();
      const refreshed =
        currentToken && currentToken !== attemptedToken
          ? true
          : await refreshOnce(firstAttempt.generation);
      if (refreshed && !signal?.aborted && sameSession()) {
        // Release the 401 body before replaying on a new request.
        await response.body?.cancel().catch(() => undefined);
        // Generation may have changed during the awaited cancel:
        // never replay under a replacement identity.
        if (!sameSession()) {
          throw new ApiError({ code: "UNAUTHENTICATED", status: 401 });
        }
        ({ response } = await attempt());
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
    const text = await response.text();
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
