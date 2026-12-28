import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { createAuthRoutes } from "../hono.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";

// The HTTP surface of PATCH /auth/password, which the service cases do not
// reach: the refusals a client actually sees (401 without a token, 403 for
// a wrong current password or a refused Origin, 422 for a weak password)
// and the success body. Review 005 asked for this case on the cure head.

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const identifier = "change-password-route@example.com";
const password = "correct-horse-9";
const newPassword = "another-horse-9";
const origin = "https://erp.example.com";

async function setup() {
  const mem = createMemoryAuthStore();
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash: await hashPassword(password),
  });
  const clock = { at: new Date("2026-12-25T10:00:00Z") };
  const service = createAuthService({ store: mem.store, keys, now: () => clock.at });
  const app = createAuthRoutes(service, { allowedOrigins: [origin] });
  return { mem, service, app };
}

type App = Awaited<ReturnType<typeof setup>>["app"];

async function signIn(app: App) {
  const res = await app.request("/auth/sign-in", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as { accessToken: string; sessionId: string };
}

function change(app: App, body: unknown, headers: Record<string, string> = {}) {
  return app.request("/auth/password", {
    method: "PATCH",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("PATCH /auth/password", () => {
  it("refuses without a bearer token", async () => {
    const { app } = await setup();
    const res = await change(app, { currentPassword: password, newPassword }, { origin });
    expect(res.status).toBe(401);
  });

  it("refuses a write from a foreign Origin", async () => {
    const { app } = await setup();
    const signedIn = await signIn(app);
    const res = await change(
      app,
      { currentPassword: password, newPassword },
      { origin: "https://evil.example.com", authorization: `Bearer ${signedIn.accessToken}` },
    );
    expect(res.status).toBe(403);
  });

  it("answers 403 for a wrong current password and 422 for a weak new one", async () => {
    const { app } = await setup();
    const signedIn = await signIn(app);

    const wrong = await change(
      app,
      { currentPassword: "not-the-password", newPassword },
      { origin, authorization: `Bearer ${signedIn.accessToken}` },
    );
    expect(wrong.status).toBe(403);
    expect(((await wrong.json()) as { error: string }).error).toBe("INVALID_CURRENT_PASSWORD");

    const weak = await change(
      app,
      { currentPassword: password, newPassword: "short" },
      { origin, authorization: `Bearer ${signedIn.accessToken}` },
    );
    expect(weak.status).toBe(422);
    expect(((await weak.json()) as { error: string }).error).toBe("WEAK_PASSWORD");
  });

  it("answers 429 once the current-password attempts are capped", async () => {
    // The service throttles this check, so the route can return 429 and the
    // OpenAPI document has to carry it. Five wrong attempts fill the cap;
    // the sixth is refused before any verify, whatever password it carries.
    const { app } = await setup();
    const signedIn = await signIn(app);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = await change(
        app,
        { currentPassword: "not-the-password", newPassword },
        { origin, authorization: `Bearer ${signedIn.accessToken}` },
      );
      expect(wrong.status).toBe(403);
    }
    const capped = await change(
      app,
      { currentPassword: password, newPassword },
      { origin, authorization: `Bearer ${signedIn.accessToken}` },
    );
    expect(capped.status).toBe(429);
    expect(((await capped.json()) as { error: string }).error).toBe("TOO_MANY_ATTEMPTS");
  });

  it("returns the revoked count and leaves the caller signed in", async () => {
    const { app } = await setup();
    const first = await signIn(app);
    await signIn(app);

    const res = await change(
      app,
      { currentPassword: password, newPassword },
      { origin, authorization: `Bearer ${first.accessToken}` },
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { revoked: number }).revoked).toBe(1);

    // The caller's own session still lists.
    const listed = await app.request("/auth/sessions", {
      headers: { authorization: `Bearer ${first.accessToken}` },
    });
    expect(listed.status).toBe(200);
  });
});
