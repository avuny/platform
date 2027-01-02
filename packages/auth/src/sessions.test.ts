import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { AuthErrorCode } from "./errors.js";
import { createAuthRoutes } from "./hono.js";
import { createAuthService, type AuthService } from "./service.js";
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


// #424: protected services take the proven caller, not a token. Tests prove
// the caller the way route middleware does, through requireAuth.
async function callerOf(
  service: Pick<AuthService, "requireAuth">,
  accessToken: string,
) {
  const result = await service.requireAuth(accessToken);
  if (!result.ok) throw new Error(`requireAuth failed: ${result.error}`);
  return result.data;
}

describe("session list (S3)", () => {
  it("lists the caller's sessions newest first and marks the current one", async () => {
    const { service, signIn } = await setup();
    const first = await signIn("web");
    const second = await signIn("mobile");

    const listed = await service.listSessions(await callerOf(service, second.accessToken));
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    const rows = listed.data.sessions;
    expect(rows).toHaveLength(2);
    expect(listed.data.truncated).toBe(false);
    expect(rows.every((s) => s.id === first.sessionId || s.id === second.sessionId)).toBe(true);
    // Exactly one row is the calling session, and it is the one the token
    // was minted for - not simply the newest.
    expect(rows.filter((s) => s.current)).toHaveLength(1);
    expect(rows.find((s) => s.current)?.id).toBe(second.sessionId);
    // Newest first within a group of live sessions.
    expect(rows[0]?.createdAt.getTime())
      .toBeGreaterThanOrEqual(rows[1]?.createdAt.getTime() ?? 0);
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

    const listed = await service.listSessions(await callerOf(service, mine.accessToken));
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data.sessions.map((s) => s.id)).not.toContain(theirs.sessionId);
    expect(listed.data.sessions.every((s) => s.id !== theirs.sessionId)).toBe(true);
  });

  it("refuses a list with no valid token", async () => {
    // #424: the refusal lives in requireAuth, which route middleware runs
    // before the handler; the service only ever sees a proven caller.
    const { service, app } = await setup();
    const proved = await service.requireAuth("not-a-token");
    expect(proved.ok).toBe(false);
    if (proved.ok) return;
    expect(proved.error).toBe(AuthErrorCode.UNAUTHENTICATED);
    const listed = await app.request("/auth/sessions", bearer("not-a-token"));
    expect(listed.status).toBe(401);
  });

  it("keeps the caller's own live session on the page when newer dead rows fill the cap", async () => {
    // #230 review B4: the list used to be `created_at desc limit N` over
    // live and dead rows alike, so newer revoked or expired rows pushed
    // older live sessions - the caller's own included - off the page,
    // where they stayed valid and individually unrevocable. Here the
    // caller's session is the oldest of five and the four newer ones are
    // revoked: it must still be on the page, first.
    const { service, signIn } = await setup();
    const mine = await signIn("web");
    for (let i = 0; i < 4; i += 1) {
      const doomed = await signIn("mobile");
      const revoked = await service.revokeSession({
        caller: await callerOf(service, mine.accessToken), sessionId: doomed.sessionId,
        ip: null, userAgent: null,
      });
      expect(revoked.ok).toBe(true);
    }

    const listed = await service.listSessions(await callerOf(service, mine.accessToken), 3);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data.sessions).toHaveLength(3);
    expect(listed.data.sessions[0]?.id).toBe(mine.sessionId);
    expect(listed.data.sessions[0]?.current).toBe(true);
    // Five rows exist, three are shown: the client is told there are more.
    expect(listed.data.truncated).toBe(true);
  });

  it("lists live sessions ahead of newer revoked ones and reports a complete page", async () => {
    const { service, signIn } = await setup();
    const live = await signIn("web");
    const dead = await signIn("mobile");
    const revoked = await service.revokeSession({
      caller: await callerOf(service, live.accessToken), sessionId: dead.sessionId,
      ip: null, userAgent: null,
    });
    expect(revoked.ok).toBe(true);

    const listed = await service.listSessions(await callerOf(service, live.accessToken));
    if (!listed.ok) throw new Error(`list failed: ${listed.error}`);
    expect(listed.data.sessions.map((s) => s.id)).toEqual([live.sessionId, dead.sessionId]);
    expect(listed.data.sessions[1]?.revokedAt).not.toBeNull();
    expect(listed.data.truncated).toBe(false);
  });
});

describe("revoke one session (S3)", () => {
  it("revokes the named session of the caller and leaves the others live", async () => {
    const { service, signIn } = await setup();
    const keep = await signIn("web");
    const drop = await signIn("mobile");

    const revoked = await service.revokeSession({
      caller: await callerOf(service, keep.accessToken),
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
      caller: await callerOf(service, mine.accessToken),
      sessionId: theirs.sessionId,
      ip: null, userAgent: null,
    });
    const unknown = await service.revokeSession({
      caller: await callerOf(service, mine.accessToken),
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
      caller: await callerOf(service, a.accessToken), ip: null, userAgent: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.revoked).toBe(3);

    for (const token of [a, b, c]) {
      expect((await service.requireAuth(token.accessToken)).ok).toBe(false);
    }
    const { sessions: rows } = await mem.store.listSessions({
      identityId: a.identityId, currentSessionId: a.sessionId,
      now: new Date(), limit: 10,
    });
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
      caller: await callerOf(service, mine.accessToken), ip: null, userAgent: null,
    });
    expect(result.ok).toBe(true);
    expect((await service.requireAuth(theirs.accessToken)).ok).toBe(true);
  });
});

describe("revocation audit (S3, external review 8106998266)", () => {
  it("audits exactly the sessions sign-out-all revokes, with no cap on the audited set", async () => {
    const { mem, service, signIn } = await setup();
    const caller = await signIn();
    // More live sessions than the old snapshot cap: the previous
    // implementation audited a 1,000-row snapshot taken before the
    // revoke, so sessions past it were revoked with no evidence at all.
    const idleExpiresAt = new Date(Date.now() + 3_600_000);
    const absoluteExpiresAt = new Date(Date.now() + 86_400_000);
    for (let i = 0; i < 1_001; i += 1) {
      await mem.store.createSession({
        identityId: caller.identityId,
        expectedSecurityVersion: 1,
        platform: "web",
        idleExpiresAt,
        absoluteExpiresAt,
        ip: null,
        userAgent: null,
        refreshTokenHash: `hash-${i}`,
      });
    }

    const result = await service.signOutAllSessions({
      caller: await callerOf(service, caller.accessToken), ip: null, userAgent: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const audited = mem.audit.filter(
      (event) => event.eventType === "auth.sign_out" &&
        (event.metadata as { scope?: string } | undefined)?.scope === "all",
    );
    // 1,002 live sessions (the caller's own plus the seeded 1,001), and
    // one audit row for each - the audited set is the revoked set.
    expect(result.data.revoked).toBe(1_002);
    expect(audited).toHaveLength(result.data.revoked);
    expect(new Set(audited.map((event) => event.sessionId)).size).toBe(result.data.revoked);
  });

  it("writes exactly one audit row when two revokes of the same session race", async () => {
    const { mem, service, signIn } = await setup();
    const caller = await signIn();
    const target = await signIn("mobile");

    const [a, b] = await Promise.all([
      service.revokeSession({
        caller: await callerOf(service, caller.accessToken), sessionId: target.sessionId,
        ip: null, userAgent: null,
      }),
      service.revokeSession({
        caller: await callerOf(service, caller.accessToken), sessionId: target.sessionId,
        ip: null, userAgent: null,
      }),
    ]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);

    const audited = mem.audit.filter(
      (event) => event.eventType === "auth.sign_out" &&
        (event.metadata as { scope?: string } | undefined)?.scope === "one" &&
        event.sessionId === target.sessionId,
    );
    // Only the call that changed the row audits it; the loser writes
    // nothing, so a double revoke cannot double-audit.
    expect(audited).toHaveLength(1);
  });

  it("answers a malformed session id with the same 401 as an unknown one", async () => {
    const { app, signIn } = await setup();
    const caller = await signIn();
    const headers = { authorization: `Bearer ${caller.accessToken}` };

    const malformed = await app.request("/auth/sessions/not-a-uuid", { method: "DELETE", headers });
    const unknown = await app.request(
      "/auth/sessions/00000000-0000-7000-8000-000000000000",
      { method: "DELETE", headers },
    );
    expect(malformed.status).toBe(401);
    expect(unknown.status).toBe(401);
    // Same body, not merely the same status: the two are indistinguishable.
    expect(await malformed.json()).toEqual(await unknown.json());
  });
});

describe("session routes (S3)", () => {
  it("serves the list, revokes one by id, and signs out everywhere over HTTP", async () => {
    const { app, signIn } = await setup();
    const first = await signIn("web");
    const second = await signIn("mobile");

    const listed = await app.request("/auth/sessions", bearer(second.accessToken));
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as {
      sessions: Array<{ id: string; current: boolean }>;
      truncated: boolean;
    };
    expect(body.sessions).toHaveLength(2);
    expect(body.truncated).toBe(false);
    expect(body.sessions.find((row) => row.current)?.id).toBe(second.sessionId);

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
