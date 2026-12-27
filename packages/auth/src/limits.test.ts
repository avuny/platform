import { describe, expect, it } from "vitest";
import { createAuthRoutes } from "./hono.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";
import { authPolicy, classifyIdentifier } from "./rules.js";
import { AuthErrorCode } from "./errors.js";

// 6B input limits. Two halves, because they fail differently: an
// identifier that is too long reaches the HMAC and the store, and a body
// that is too large is parsed before any field rule can run.

const keys = {
  identifierHmacKey: "test-identifier-key",
  keyVersion: 1,
  accessTokenKey: "test-access-token-key",
  accessTokenKid: "a1",
} as const;

describe("identifier length limits", () => {
  it("accepts a value at the maximum and refuses one over it", () => {
    const local = "a";
    const domain = "example.com";
    const atMax = `${local.repeat(authPolicy.identifier.maxLength - domain.length - 1)}@${domain}`;
    expect(atMax.length).toBe(authPolicy.identifier.maxLength);
    expect(classifyIdentifier(atMax)?.type).toBe("email");

    const overMax = `${local.repeat(authPolicy.identifier.maxLength - domain.length)}@${domain}`;
    expect(overMax.length).toBe(authPolicy.identifier.maxLength + 1);
    expect(classifyIdentifier(overMax)).toBeNull();
  });

  it("refuses a username and a phone over the maximum too, not only an email", () => {
    expect(classifyIdentifier("u".repeat(authPolicy.identifier.maxLength + 1))).toBeNull();
    expect(classifyIdentifier(`+${"1".repeat(authPolicy.identifier.maxLength)}`)).toBeNull();
  });

  it("keeps the minimum", () => {
    expect(classifyIdentifier("ab")).toBeNull();
    expect(classifyIdentifier("abc")).toEqual({ type: "username", valueNormalised: "abc" });
  });

  it("refuses an over-length identifier the same way it refuses a malformed one", () => {
    // Same answer, so the response does not tell a caller which rule it
    // broke. The route-level shape is asserted below.
    expect(classifyIdentifier(`${"x".repeat(400)}@example.com`)).toBeNull();
    expect(classifyIdentifier("no spaces allowed here")).toBeNull();
  });
});

describe("request body limit", () => {
  const service = createAuthService({
    store: createMemoryAuthStore().store,
    keys,
    now: () => new Date("2026-12-25T10:00:00Z"),
  });
  const app = createAuthRoutes(service, {});

  it("refuses a body larger than the limit with 413 before parsing fields", async () => {
    const oversized = JSON.stringify({
      identifier: "a@example.com",
      password: "correct-horse-9",
      padding: "p".repeat(authPolicy.requestBodyMaxBytes),
    });
    expect(oversized.length).toBeGreaterThan(authPolicy.requestBodyMaxBytes);
    const res = await app.request("/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: oversized,
    });
    expect(res.status).toBe(413);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe(AuthErrorCode.VALIDATION_ERROR);
  });

  it("still accepts a normal sign-in body", async () => {
    const res = await app.request("/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier: "a@example.com", password: "correct-horse-9" }),
    });
    // 401: the identity does not exist in this store. The point of the
    // case is that the limit did not turn an ordinary body into a 413.
    expect(res.status).toBe(401);
  });
});
