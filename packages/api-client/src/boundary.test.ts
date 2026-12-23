import { describe, expect, it } from "vitest";
import { classifyBoundaryError } from "./boundary.js";
import { ApiError } from "./errors.js";

describe("classifyBoundaryError", () => {
  it("401/403 are auth, not retryable", () => {
    const v = classifyBoundaryError(new ApiError({ code: "UNAUTHORIZED", messageKey: "auth.required", status: 401 }));
    expect(v).toMatchObject({ kind: "auth", retryable: false, messageKey: "auth.required" });
  });
  it("network and 5xx are retryable; 4xx api errors are not", () => {
    expect(classifyBoundaryError(new ApiError({ code: "NETWORK_ERROR" }))).toMatchObject({ kind: "network", retryable: true });
    expect(classifyBoundaryError(new ApiError({ code: "BOOM", status: 503 })).retryable).toBe(true);
    expect(classifyBoundaryError(new ApiError({ code: "CONFLICT", status: 409 }))).toMatchObject({ kind: "api", retryable: false });
  });
  it("render/unknown errors are retryable with UNKNOWN_ERROR key", () => {
    expect(classifyBoundaryError(new Error("render"))).toMatchObject({ kind: "unknown", retryable: true, messageKey: "UNKNOWN_ERROR" });
  });
});
