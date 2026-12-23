// Headless error-boundary logic (issue #50 kit train). No books
// precedent by this name; new kit logic. Classification + view
// model only: fallback rendering belongs to web-ui/mobile-ui, text
// resolution to host i18n (messageKey, D-0004).
import { Component, type ReactNode } from "react";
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

export interface BoundaryFallbackView extends BoundaryErrorView {
  retry: () => void;
  reset: () => void;
}

export interface ApiErrorBoundaryProps {
  children: ReactNode;
  /** Host renders fallback markup from the view model. */
  fallback: (view: BoundaryFallbackView) => ReactNode;
  onError?: (error: unknown, view: BoundaryErrorView) => void;
  /** Changing any key resets a tripped boundary. */
  resetKeys?: readonly unknown[];
}

interface BoundaryState {
  error: unknown;
  resetKeys: readonly unknown[];
}

const keysChanged = (
  a: readonly unknown[],
  b: readonly unknown[],
): boolean => a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));

/** Render-prop boundary: logic here, markup in the host fallback. */
export class ApiErrorBoundary extends Component<
  ApiErrorBoundaryProps,
  BoundaryState
> {
  state: BoundaryState = { error: null, resetKeys: this.props.resetKeys ?? [] };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { error };
  }

  static getDerivedStateFromProps(
    props: ApiErrorBoundaryProps,
    state: BoundaryState,
  ): Partial<BoundaryState> | null {
    const nextKeys = props.resetKeys ?? [];
    if (state.error !== null && keysChanged(state.resetKeys, nextKeys)) {
      return { error: null, resetKeys: nextKeys };
    }
    return { resetKeys: nextKeys };
  }

  componentDidCatch(error: unknown): void {
    this.props.onError?.(error, classifyBoundaryError(error));
  }

  private reset = (): void => this.setState({ error: null });

  render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;
    const view = classifyBoundaryError(error);
    return this.props.fallback({
      ...view,
      retry: this.reset,
      reset: this.reset,
    });
  }
}
