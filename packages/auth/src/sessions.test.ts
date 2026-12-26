import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { AuthErrorCode } from "./errors.js";
import { createAuthRoutes } from "./hono.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";

// S3 account management, first slice: session list, revoke one, sign out
// everywhere. These are the three capabilities that needed no schema
// change and no reauth ruling, so they carry their own proof here rather
// than waiting behind the gated areas on #12.
const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const password = "correct-horse-9";

async function setup() {
  const mem = createMemoryAuthStore();
  const passwordHash = await hashPassword(password);
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: "user@example.com",
      isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash,
  });
  const service = createAuthService({ store: mem.store, keys });
  const app = createAuthRoutes(service);

  const signIn = async (platform: "web" | "mobile" = "web", identifier = "user@example.com") => {
    const result = await service.signIn({
      identifier, password, platform, ip: "203.0.113.7", userAgent: "test",
    });
    if (!result.ok) throw new Error(`sign-in failed: ${result.error}`);
    return result.data;
  };

  return { mem, service, app, signIn };
}

const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

describe("session list (S3)", () => {
  it("lists the caller's sessions newest first and marks the current one", async () => {
    const { service, signIn } = await setup();
    const first = await signIn("web");
    const second = await signIn("mobile");

    const listed = await service.listSessions(second.accessToken);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data).toHaveLength(2);
    expect(listed.data.every((s) => s.id === first.sessionId || s.id === second.sessionId)).toBe(true);
    // Exactly one row is the calling session, and it is the one the token
    // was minted for - not simply the newest.
    expect(listed.data.filter((s) => s.current)).toHaveLength(1);
    expect(listed.data.find((s) => s.current)?.id).toBe(second.sessionId);
    // Newest first.
    expect(listed.data[0]?.createdAt.getTime())
      .toBeGreaterThanOrEqual(listed.data[1]?.createdAt.getTime() ?? 0);
  });

  it("never lists another identity's sessions", async () => {
    const { mem, service, signIn } = await setup();
    const mine = await signIn();
    const otherHash = await hashPassword(password);
    mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: "other@example.com",
        isPrimary: true, verifiedAt: new Date(),
      },
      passwordHash: otherHash,
    });
    const theirs = await signIn("web", "other@example.com");

    const listed = await service.listSessions(mine.accessToken);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data.map((s) => s.id)).not.toContain(theirs.sessionId);
    expect(listed.data.every((s) => s.id !== theirs.sessionId)).toBe(true);
  });

  it("refuses a list with no valid token", async () => {
    const { service } = await setup();
    const listed = await service.listSessions("not-a-token");
    expect(listed.ok).toBe(false);
    if (listed.ok) return;
    expect(listed.error).toBe(AuthErrorCode.UNAUTHENTICATED);
  });
});

describe("revoke one session (S3)", () => {
  it("revokes the named session of the caller and leaves the others live", async () => {
    const { service, signIn } = await setup();
    const keep = await signIn("web");
    const drop = await signIn("mobile");

    const revoked = await service.revokeSession({
      accessToken: keep.accessToken,
      sessionId: drop.sessionId,
      ip: null, userAgent: null,
    });
    expect(revoked.ok).toBe(true);

    // The revoked session can no longer authenticate; the caller's can.
    expect((await service.requireAuth(drop.accessToken)).ok).toBe(false);
    expect((await service.requireAuth(keep.accessToken)).ok).toBe(true);
  });

  it("answers a foreign session id exactly as it answers an unknown one", async () => {
    const { mem, service, signIn } = await setup();
    const mine = await signIn();
    mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: "other@example.com",
        isPrimary: true, verifiedAt: new Date(),
      },
      passwordHash: await hashPassword(password),
    });
    const theirs = await signIn("web", "other@example.com");

    const foreign = await service.revokeSession({
      accessToken: mine.accessToken,
      sessionId: theirs.sessionId,
      ip: null, userAgent: null,
    });
    const unknown = await service.revokeSession({
      accessToken: mine.accessToken,
      sessionId: "00000000-0000-7000-8000-000000000000",
      ip: null, userAgent: null,
    });
    expect(foreign.ok).toBe(false);
    expect(unknown.ok).toBe(false);
    if (foreign.ok || unknown.ok) return;
    // Indistinguishable: the endpoint cannot be used to probe session ids.
    expect(foreign.error).toBe(unknown.error);
    expect(foreign.error).toBe(AuthErrorCode.UNAUTHENTICATED);
    // And the foreign session is untouched.
    expect((await service.requireAuth(theirs.accessToken)).ok).toBe(true);
  });
});

describe("sign out everywhere (S3)", () => {
  it("revokes every live session including the caller's and reports the count", async () => {
    const { mem, service, signIn } = await setup();
    const a = await signIn("web");
    const b = await signIn("mobile");
    const c = await signIn("web");

    const result = await service.signOutAllSessions({
      accessToken: a.accessToken, ip: null, userAgent: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.revoked).toBe(3);

    for (const token of [a, b, c]) {
      expect((await service.requireAuth(token.accessToken)).ok).toBe(false);
    }
    const rows = await mem.store.listSessions(a.identityId, 10);
    expect(rows.every((s) => s.revokedAt !== null)).toBe(true);
    expect(rows.every((s) => s.revokeReason === "sign_out_all")).toBe(true);
  });

  it("does not touch another identity's sessions", async () => {
    const { mem, service, signIn } = await setup();
    const mine = await signIn();
    mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: "other@example.com",
        isPrimary: true, verifiedAt: new Date(),
      },
      passwordHash: await hashPassword(password),
    });
    const theirs = await signIn("web", "other@example.com");

    const result = await service.signOutAllSessions({
      accessToken: mine.accessToken, ip: null, userAgent: null,
    });
    expect(result.ok).toBe(true);
    expect((await service.requireAuth(theirs.accessToken)).ok).toBe(true);
  });
});

describe("session routes (S3)", () => {
  it("serves the list, revokes one by id, and signs out everywhere over HTTP", async () => {
    const { app, signIn } = await setup();
    const first = await signIn("web");
    const second = await signIn("mobile");

    const listed = await app.request("/auth/sessions", bearer(second.accessToken));
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as Array<{ id: string; current: boolean }>;
    expect(body).toHaveLength(2);
    expect(body.find((row) => row.current)?.id).toBe(second.sessionId);

    const revoked = await app.request(
      `/auth/sessions/${first.sessionId}`,
      { method: "DELETE", headers: { authorization: `Bearer ${second.accessToken}` } },
    );
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toBe(true);

    const all = await app.request(
      "/auth/sessions/sign-out-all",
      { method: "POST", headers: { authorization: `Bearer ${second.accessToken}` } },
    );
    expect(all.status).toBe(200);
    expect(await all.json()).toEqual({ revoked: 1 });

    // Everything is gone: the token that made the call no longer works.
    const after = await app.request("/auth/sessions", bearer(second.accessToken));
    expect(after.status).toBe(401);
  });

  it("answers 401 with no bearer token", async () => {
    const { app } = await setup();
    const listed = await app.request("/auth/sessions");
    expect(listed.status).toBe(401);
  });
});
