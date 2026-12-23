// Fetch mutator for Orval-generated clients. Named divergence from
// books' axios customInstance (coordinator ruling, Fleet Sync #6
// 2026-12-23): erp-web has no axios and fetch serves web + React
// Native hosts from one implementation. Hosts inject base URL,
// token provider and locale; screens never see this module — only
// a surface's *-api.ts wrappers import the generated client.
import { ApiError, parseApiError } from "./errors.js";

export interface FetchMutatorOptions {
  /** e.g. "/api" same-origin proxy (web) or absolute origin (mobile). */
  baseUrl: string;
  getAccessToken?: () => string | null | undefined;
  getLocale?: () => string | null | undefined;
  fetchImpl?: typeof fetch;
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

/** Books `{ success, data }` envelope: unwrap success, throw failure. */
function unwrap(body: unknown, status: number): unknown {
  if (
    typeof body === "object" && body !== null &&
    "success" in body && typeof (body as { success: unknown }).success === "boolean"
  ) {
    const envelope = body as { success: boolean; data?: unknown };
    if (envelope.success) return envelope.data;
    throw parseApiError(body, status);
  }
  return body;
}

export function createFetchMutator(options: FetchMutatorOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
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
    let response: Response;
    try {
      response = await fetchImpl(
        withParams(joinUrl(options.baseUrl, config.url), config.params),
        {
          ...init,
          method: config.method ?? init.method ?? "GET",
          headers,
          signal: config.signal ?? init.signal,
          body:
            init.body ??
            (config.data === undefined ? undefined : JSON.stringify(config.data)),
        },
      );
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") throw cause;
      throw new ApiError({ code: "NETWORK_ERROR" });
    }
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    if (!response.ok) throw parseApiError(body, response.status);
    return unwrap(body, response.status) as T;
  };
}
