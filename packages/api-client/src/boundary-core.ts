// Pure error-boundary logic (issue #152, the #116/#127 pure-entry
// pattern): classification + view model + reset-keys comparison,
// with no React imports, for server, tests and non-render hosts.
// Fallback rendering belongs to web-ui/mobile-ui, text resolution
// to host i18n (messageKey, D-0004). `./boundary` wraps this with
// the render-prop component and re-exports it.
import { isApiError } from "./errors.js";

export type BoundaryErrorKind = "auth" | "network" | "api" | "unknown";

export interface BoundaryErrorView {
  kind: BoundaryErrorKind;
  code: string;
  messageKey: string;
  /** Retry can plausibly succeed (network / 5xx / render error). */
  retryable: boolean;
}

export function classifyBoundaryError(error: unknown): BoundaryErrorView {
  if (isApiError(error)) {
    if (error.status === 401 || error.status === 403) {
      return {
        kind: "auth",
        code: error.code,
        messageKey: error.messageKey,
        retryable: false,
      };
    }
    if (error.code === "NETWORK_ERROR") {
      return {
        kind: "network",
        code: error.code,
        messageKey: error.messageKey,
        retryable: true,
      };
    }
    return {
      kind: "api",
      code: error.code,
      messageKey: error.messageKey,
      retryable: (error.status ?? 0) >= 500,
    };
  }
  return {
    kind: "unknown",
    code: "UNKNOWN_ERROR",
    messageKey: "UNKNOWN_ERROR",
    retryable: true,
  };
}

/** True when reset keys differ by length or any Object.is identity. */
export function boundaryResetKeysChanged(
  a: readonly unknown[],
  b: readonly unknown[],
): boolean {
  return a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
}
