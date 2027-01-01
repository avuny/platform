// Fetch mutator for Orval-generated clients. Named divergence from
// books' axios customInstance (coordinator ruling, Fleet Sync #6
// 2026-12-23): erp-web has no axios and fetch serves web + React
// Native hosts from one implementation. Hosts inject base URL,
// token provider and locale; screens never see this module — only
// a surface's *-api.ts wrappers import the generated client.
import { ApiError, parseApiError, parseRetryAfter } from "./errors.js";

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

export function createFetchMutator(options: FetchMutatorOptions) {
  // Resolve the global fetch lazily so a host/test replacing
  // globalThis.fetch after import is honoured.
  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  return async function customInstance<T>(
    configOrUrl: MutatorRequestConfig | string,
    init: RequestInit = {},
  ): Promise<T> {
    const config: MutatorRequestConfig =
      typeof configOrUrl === "string"
        ? { url: configOrUrl, method: init.method, signal: init.signal ?? undefined }
        : configOrUrl;
    const headers = new Headers(config.headers);
    for (const [k, v] of new Headers(init.headers)) headers.set(k, v);
    for (const [k, v] of Object.entries(options.hostHeaders ?? {})) {
      if (!headers.has(k)) headers.set(k, v);
    }
    const token = options.getAccessToken?.();
    if (token && !headers.has("authorization")) {
      headers.set("authorization", `Bearer ${token}`);
    }
    const locale = options.getLocale?.();
    if (locale && !headers.has("accept-language")) {
      headers.set("accept-language", locale);
    }
    const hasBody = config.data !== undefined || init.body !== undefined;
    if (hasBody && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    // Bounded deadline (gate F7, PR #179): compose the caller's
    // signal with a timeout signal so a hung request settles as
    // REQUEST_TIMEOUT instead of pending forever. A caller abort
    // still passes through as AbortError, never as a timeout.
    const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    const callerSignal = config.signal ?? init.signal ?? undefined;
    const deadline = new AbortController();
    let timedOut = false;
    const onCallerAbort = () => deadline.abort(callerSignal?.reason);
    if (callerSignal?.aborted) onCallerAbort();
    else callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            deadline.abort();
          }, timeoutMs)
        : undefined;
    let response: Response;
    let text: string;
    try {
      response = await fetchImpl(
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
      text = response.status === 204 ? "" : await response.text();
    } catch (cause) {
      if (timedOut) throw new ApiError({ code: "REQUEST_TIMEOUT" });
      if (cause instanceof Error && cause.name === "AbortError") throw cause;
      throw new ApiError({ code: "NETWORK_ERROR" });
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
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
