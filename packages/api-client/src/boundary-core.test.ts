import { describe, expect, it } from "vitest";
import {
  boundaryResetKeysChanged,
  classifyBoundaryError,
} from "./boundary-core.js";
import { ApiError } from "./errors.js";

describe("classifyBoundaryError (pure core)", () => {
  it("401/403 are auth, not retryable, messageKey preserved", () => {
    expect(
      classifyBoundaryError(
        new ApiError({ code: "UNAUTHORIZED", messageKey: "auth.required", status: 401 }),
      ),
    ).toEqual({ kind: "auth", code: "UNAUTHORIZED", messageKey: "auth.required", retryable: false });
    expect(
      classifyBoundaryError(new ApiError({ code: "FORBIDDEN", status: 403 })),
    ).toMatchObject({ kind: "auth", retryable: false });
  });
  it("network and 5xx are retryable; other 4xx api errors are not", () => {
    expect(classifyBoundaryError(new ApiError({ code: "NETWORK_ERROR" }))).toMatchObject({
      kind: "network",
      retryable: true,
    });
    expect(classifyBoundaryError(new ApiError({ code: "BOOM", status: 500 })).retryable).toBe(true);
    expect(classifyBoundaryError(new ApiError({ code: "BOOM", status: 503 })).retryable).toBe(true);
    expect(classifyBoundaryError(new ApiError({ code: "CONFLICT", status: 409 }))).toMatchObject({
      kind: "api",
      retryable: false,
    });
    expect(classifyBoundaryError(new ApiError({ code: "NO_STATUS" }))).toMatchObject({
      kind: "api",
      retryable: false,
    });
  });
  it("non-ApiError values are unknown and retryable, never throw", () => {
    for (const value of [new Error("render"), "boom", null, undefined, 42, {}]) {
      expect(classifyBoundaryError(value)).toEqual({
        kind: "unknown",
        code: "UNKNOWN_ERROR",
        messageKey: "UNKNOWN_ERROR",
        retryable: true,
      });
    }
  });
});

describe("boundaryResetKeysChanged", () => {
  it("identical keys do not reset", () => {
    const key = { id: 1 };
    expect(boundaryResetKeysChanged([], [])).toBe(false);
    expect(boundaryResetKeysChanged([key, "a", 1], [key, "a", 1])).toBe(false);
    expect(boundaryResetKeysChanged([Number.NaN], [Number.NaN])).toBe(false);
  });
  it("length or identity change resets", () => {
    expect(boundaryResetKeysChanged(["a"], ["a", "b"])).toBe(true);
    expect(boundaryResetKeysChanged(["a", "b"], ["a"])).toBe(true);
    expect(boundaryResetKeysChanged([{ id: 1 }], [{ id: 1 }])).toBe(true);
    expect(boundaryResetKeysChanged([0], [-0])).toBe(true);
  });
});
