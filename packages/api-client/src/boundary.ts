// Headless error-boundary component (issue #50 kit train). Pure
// classification lives in `./boundary-core` (issue #152) and is
// re-exported here; fallback rendering belongs to web-ui/mobile-ui,
// text resolution to host i18n (messageKey, D-0004).
import { Component, type ReactNode } from "react";
import {
  boundaryResetKeysChanged,
  classifyBoundaryError,
  type BoundaryErrorView,
} from "./boundary-core.js";

export * from "./boundary-core.js";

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
    if (state.error !== null && boundaryResetKeysChanged(state.resetKeys, nextKeys)) {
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
