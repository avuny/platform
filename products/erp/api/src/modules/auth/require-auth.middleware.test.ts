import { describe, expect, it, vi } from "vitest";
import { createOpenAPIRouter } from "@avuny/hono";
import type { AuthService } from "@avuny/auth";
import {
  createRequireAuth,
  type AuthContextEnv,
} from "./require-auth.middleware.js";
import type { Context } from "hono";

function appWith(requireAuthResult: unknown) {
  const requireAuth = vi.fn(async () => requireAuthResult);
  const auth = { requireAuth } as unknown as AuthService;
  const app = createOpenAPIRouter();
  app.use("/protected", createRequireAuth({ auth }));
  app.get("/protected", (c) =>
    c.json((c as Context<AuthContextEnv>).get("user"), 200),
  );
  return { app, requireAuth };
}

describe("createRequireAuth (#174)", () => {
  it("sets the typed context user once and lets the handler read it", async () => {
    const { app, requireAuth } = appWith({
      ok: true,
      data: { identityId: "id-1", sessionId: "sess-1" },
    });
    const res = await app.request("/protected", {
      headers: { authorization: "Bearer token-1" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      identityId: "id-1",
      sessionId: "sess-1",
    });
    expect(requireAuth).toHaveBeenCalledTimes(1);
    expect(requireAuth).toHaveBeenCalledWith("token-1");
  });

  it("refuses with the existing auth envelope when unauthenticated", async () => {
    const { app } = appWith({ ok: false, error: "UNAUTHENTICATED" });
    const res = await app.request("/protected");
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      error: "UNAUTHENTICATED",
      messageKey: "auth:errors.UNAUTHENTICATED",
    });
  });
});
