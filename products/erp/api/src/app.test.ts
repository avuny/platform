import { hashPassword } from "@avuny/auth";
import { createMemoryAuthStore } from "@avuny/auth/testing";
import { describe, expect, it, vi } from "vitest";
import { logger, type Logger } from "@avuny/logger";
import type { AuthRoutesOptions } from "@avuny/auth/hono";
import { createErpApiApp } from "./app.js";

// Integration: real Hono app + real auth service (in-memory store
// until the schema gate lets the drizzle store + Postgres land).
async function setup(
  routeOptions: Omit<AuthRoutesOptions, "translateError"> = {},
  docsEnabled = true,
) {
  const mem = createMemoryAuthStore();
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: "user@example.com",
      isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash: await hashPassword("correct-horse-9"),
  });
  const { app } = createErpApiApp({
    store: mem.store,
    keys: {
      identifierHmacKey: "test-hmac", keyVersion: 1,
      accessTokenKey: "test-signing", accessTokenKid: "k1",
    },
  }, {
    // The suite sends Origin headers, and the Origin check is closed by
    // default: a test that is not about the allowlist configures the
    // allowlist the product would ship, rather than leaving it unset and
    // relying on the old fail-open behaviour.
    allowedOrigins: ["https://erp.example"],
    ...routeOptions,
  }, undefined, { docsEnabled });
  return { app, mem };
}
const json = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("erp/api auth integration", () => {
  it("sign-in (web) sets HttpOnly refresh cookie, /auth/me, refresh rotates cookie, sign-out revokes", async () => {
    const { app } = await setup();
    const signIn = await app.request("/auth/sign-in", json({
      identifier: "user@example.com", password: "correct-horse-9",
    }));
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("refresh_token=");
    expect(cookie.toLowerCase()).toContain("httponly");
    const body = await signIn.json() as { accessToken: string; refreshToken?: string };
    expect(body.refreshToken).toBeUndefined(); // cookie in, cookie out

    const me = await app.request("/auth/me", {
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.status).toBe(200);

    const refresh = await app.request("/auth/refresh", {
      ...json({}),
      headers: {
        "content-type": "application/json", cookie,
        "x-requested-with": "XMLHttpRequest", // books D5
      },
    });
    expect(refresh.status).toBe(200);
    expect(refresh.headers.get("set-cookie")).toContain("refresh_token=");

    const signOut = await app.request("/auth/sign-out", {
      ...json({}), headers: { "content-type": "application/json", authorization: `Bearer ${body.accessToken}` },
    });
    expect(signOut.status).toBe(200);
    const meAfter = await app.request("/auth/me", {
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(meAfter.status).toBe(401);
  });

  it("/auth/me refuses unauthenticated 401 and foreign Origin 403 (#424)", async () => {
    const { app } = await setup();
    const unauthenticated = await app.request("/auth/me");
    expect(unauthenticated.status).toBe(401);
    expect(await unauthenticated.json()).toMatchObject({
      error: "UNAUTHENTICATED",
      messageKey: "auth:errors.UNAUTHENTICATED",
    });
    // Authenticated foreign-Origin case: pins no 403/401 precedence
    // (D-AUTH-13 separate, khni #420 8309182237).
    const signIn = await app.request("/auth/sign-in", json({
      identifier: "user@example.com", password: "correct-horse-9",
    }));
    expect(signIn.status).toBe(200);
    const { accessToken } = await signIn.json() as { accessToken: string };
    const foreignOrigin = await app.request("/auth/me", {
      headers: {
        origin: "https://evil.example",
        authorization: `Bearer ${accessToken}`,
      },
    });
    expect(foreignOrigin.status).toBe(403);
    expect(await foreignOrigin.json()).toMatchObject({
      error: "INVALID_CREDENTIALS",
    });
  });

  it("wrong password and unknown identifier both 401 INVALID_CREDENTIALS; validation 422", async () => {
    const { app } = await setup();
    for (const identifier of ["user@example.com", "ghost@example.com"]) {
      const res = await app.request("/auth/sign-in", json({
        identifier, password: "wrong-password",
      }));
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({
        error: "INVALID_CREDENTIALS",
        messageKey: "auth:errors.INVALID_CREDENTIALS",
        msg: "The identifier or password is incorrect.",
      });
    }
    const bad = await app.request("/auth/sign-in", json({ identifier: "user@example.com" }));
    expect(bad.status).toBe(422);
  });

  it("Arabic Accept-Language gets Arabic msg from intl catalogue, same code + key", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/sign-in", {
      ...json({
        identifier: "user@example.com", password: "wrong-password",
      }),
      headers: { "content-type": "application/json", "accept-language": "ar-EG,ar;q=0.9" },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      error: "INVALID_CREDENTIALS",
      messageKey: "auth:errors.INVALID_CREDENTIALS",
      msg: "المعرّف أو كلمة المرور غير صحيحة.",
    });
  });

  it("serves OpenAPI document and docs like books", async () => {
    const { app } = await setup();
    const doc = await app.request("/openapi.json");
    expect(doc.status).toBe(200);
    const body = (await doc.json()) as {
      openapi: string;
      paths: Record<
        string,
        Record<string, { security?: unknown }>
      >;
      components?: { securitySchemes?: Record<string, unknown> };
    };
    expect(body.openapi).toBe("3.1.0");
    expect(Object.keys(body.paths)).toEqual(
      expect.arrayContaining(["/auth/sign-in", "/auth/refresh", "/auth/me"]),
    );
    // #424: the document names the bearer boundary the middleware enforces.
    expect(body.components?.securitySchemes?.bearerAuth).toEqual({
      type: "http",
      scheme: "bearer",
      bearerFormat: "JWT",
    });
    for (const [path, method] of [
      ["/auth/me", "get"],
      ["/auth/password", "patch"],
      ["/auth/sessions", "get"],
      ["/auth/sessions/{sessionId}", "delete"],
      ["/auth/sessions/sign-out-all", "post"],
      ["/auth/sign-out", "post"],
    ] as const) {
      expect(body.paths[path]?.[method]?.security).toEqual([
        { bearerAuth: [] },
      ]);
    }
    expect(body.paths["/auth/sign-in"]?.post?.security).toBeUndefined();
    const docs = await app.request("/docs");
    expect(docs.status).toBe(200);
  });

  it("docs are gated off by default (#162 7B fail-closed)", async () => {
    const { app } = await setup({}, false);
    expect((await app.request("/openapi.json")).status).toBe(404);
    expect((await app.request("/docs")).status).toBe(404);
    expect((await app.request("/health")).status).toBe(200);
  });

  it("request logging uses the injected logger, not the singleton (#162)", async () => {
    const childLog = { info: vi.fn(), error: vi.fn() };
    const logger = { child: vi.fn(() => childLog) } as unknown as Logger;
    const mem = createMemoryAuthStore();
    const { app } = createErpApiApp({
      store: mem.store,
      keys: {
        identifierHmacKey: "test-hmac", keyVersion: 1,
        accessTokenKey: "test-signing", accessTokenKid: "k1",
      },
    }, {}, undefined, { logger });
    const res = await app.request("/health", {
      headers: { "x-request-id": "req-162" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("req-162");
    expect(logger.child).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: "req-162", method: "GET", path: "/health" }),
    );
    expect(childLog.info).toHaveBeenCalledWith(
      expect.objectContaining({ status: 200 }),
      "request completed",
    );
  });

  it("mobile platform (header, books pattern) receives refresh token in body", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/sign-in", {
      ...json({ identifier: "user@example.com", password: "correct-horse-9" }),
      headers: { "content-type": "application/json", "x-client-platform": "mobile" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ refreshToken: expect.any(String) });
  });

  it("a request with an Origin is web even when it claims mobile: cookie, no body token", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/sign-in", {
      ...json({ identifier: "user@example.com", password: "correct-horse-9" }),
      headers: {
        "content-type": "application/json",
        "x-client-platform": "mobile",
        origin: "https://erp.example",
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie") ?? "").toContain("refresh_token=");
    const body = await res.json() as { refreshToken?: string };
    expect(body.refreshToken).toBeUndefined();
  });

  it("a cookie refresh cannot skip the CSRF header by claiming mobile", async () => {
    const { app } = await setup();
    const signIn = await app.request("/auth/sign-in", json({
      identifier: "user@example.com", password: "correct-horse-9",
    }));
    const cookie = signIn.headers.get("set-cookie") ?? "";
    const res = await app.request("/auth/refresh", {
      ...json({}),
      headers: {
        "content-type": "application/json", cookie,
        "x-client-platform": "mobile",
      },
    });
    expect(res.status).toBe(403);
  });

  it("refuses an Origin outside the product's allowlist on a cookie write", async () => {
    const { app } = await setup({ allowedOrigins: ["https://erp.example"] });
    const res = await app.request("/auth/sign-in", {
      ...json({ identifier: "user@example.com", password: "correct-horse-9" }),
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example",
      },
    });
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("a browser refresh with a body token and no cookie leaves with a cookie, not a token", async () => {
    const { app } = await setup();
    // Get a refresh token the mobile way, so the test has one to present.
    const mobile = await app.request("/auth/sign-in", {
      ...json({ identifier: "user@example.com", password: "correct-horse-9" }),
      headers: { "content-type": "application/json", "x-client-platform": "mobile" },
    });
    const { refreshToken } = await mobile.json() as { refreshToken: string };
    expect(refreshToken).toEqual(expect.any(String));
    // Now present it from a browser: Origin present, no refresh cookie.
    const res = await app.request("/auth/refresh", {
      ...json({ refreshToken }),
      headers: {
        "content-type": "application/json",
        "x-requested-with": "XMLHttpRequest",
        origin: "https://erp.example",
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie") ?? "").toContain("refresh_token=");
    const body = await res.json() as { refreshToken?: string };
    expect(body.refreshToken).toBeUndefined();
  });

  it("sign-out refuses an Origin outside the allowlist before touching the cookie", async () => {
    const { app } = await setup({ allowedOrigins: ["https://erp.example"] });
    const signIn = await app.request("/auth/sign-in", json({
      identifier: "user@example.com", password: "correct-horse-9",
    }));
    const body = await signIn.json() as { accessToken: string };
    const res = await app.request("/auth/sign-out", {
      ...json({}),
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${body.accessToken}`,
        origin: "https://evil.example",
      },
    });
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

// #310: the request logger used to mount only when a logger was
// passed, so a host that omitted the option got no request id and no
// logger child, silently. These two cases fail on that guard and pass
// only when the mount is unconditional.
describe("erp/api request logger (#310)", () => {
  it("mounts with no logger passed: the response carries a request id", async () => {
    const { app } = await setup({}, false);
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });

  it("echoes an inbound request id instead of minting a new one", async () => {
    const { app } = await setup({}, false);
    const res = await app.request("/health", {
      headers: { "x-request-id": "req-abc-123" },
    });
    expect(res.headers.get("x-request-id")).toBe("req-abc-123");
  });

  // Gate finding on #310: the two cases above prove the mount and the
  // echo, but neither proves the *default* logger path builds a
  // request-context child - and the deployed root always injects a
  // logger, so it cannot prove it either. This asserts the child the
  // middleware makes from the singleton when no option is passed, tied
  // to the id the response carries.
  // Gate findings on #310, twice cured: a spy on `logger.child` proves
  // the middleware builds a child, not that a handler can reach it; and
  // a truthiness check on the context value would still pass if the
  // parent logger, or any other object, were installed instead. This
  // runs a route after the middleware and asserts the object in the
  // context IS the child built for this request, by identity.
  it("installs the request-scoped child in the context, by identity", async () => {
    const childSpy = vi.spyOn(logger, "child");
    try {
      const { app } = await setup({}, false);
      app.get("/__logger-identity-probe", (c) => {
        const ctx = c as unknown as { get(key: string): unknown };
        const installed = ctx.get("logger");
        const built = childSpy.mock.results.at(-1)?.value as unknown;
        return c.json({
          // `installed === built` alone is vacuous when nothing is
          // mounted: both sides are undefined and it passes. The
          // mutation run on #320 caught exactly that, so presence is
          // asserted separately.
          hasInstalled: installed !== undefined,
          sameChild: installed !== undefined && installed === built,
          requestId: ctx.get("requestId") ?? null,
        });
      });
      const res = await app.request("/__logger-identity-probe");
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        hasInstalled: boolean;
        sameChild: boolean;
        requestId: string | null;
      };
      expect(body.hasInstalled).toBe(true);
      expect(body.sameChild).toBe(true);
      expect(body.requestId).toBeTruthy();
      expect(body.requestId).toBe(res.headers.get("x-request-id"));
    } finally {
      childSpy.mockRestore();
    }
  });

  it("builds a request-context logger child from the default logger", async () => {
    const childSpy = vi.spyOn(logger, "child");
    try {
      const { app } = await setup({}, false);
      const res = await app.request("/health");
      expect(res.status).toBe(200);
      expect(childSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: res.headers.get("x-request-id"),
          method: "GET",
          path: "/health",
        }),
      );
    } finally {
      childSpy.mockRestore();
    }
  });
});
