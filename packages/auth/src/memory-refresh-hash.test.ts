import { describe, expect, it } from "vitest";
import { createMemoryAuthStore } from "./testing.js";

// Issue #364: Postgres enforces `auth_refresh_tokens_token_hash_uidx`,
// so the memory auth store must not accept a second refresh-token row
// with a hash that already exists — state production cannot reach.
// Same class as the sign-up store cure in #361, different store.
describe("the memory auth store enforces refresh-token hash uniqueness", () => {
  const now = new Date("2026-12-30T00:00:00Z");

  function setup() {
    const mem = createMemoryAuthStore();
    const identity = mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: "user@example.com",
        isPrimary: true, verifiedAt: now,
      },
      passwordHash: null,
    });
    const create = (refreshTokenHash: string) => mem.store.createSession({
      identityId: identity.id,
      expectedSecurityVersion: 1,
      platform: "web",
      idleExpiresAt: new Date(now.getTime() + 60_000),
      absoluteExpiresAt: new Date(now.getTime() + 120_000),
      ip: null,
      userAgent: "test",
      refreshTokenHash,
    });
    return { mem, create };
  }

  it("rejects a second createSession reusing a hash, leaving no session", async () => {
    const { mem, create } = setup();
    const first = await create("hash-shared");
    expect(first).not.toBeNull();

    await expect(create("hash-shared")).rejects.toThrow(
      "auth_refresh_tokens_token_hash_uidx",
    );
    // The rejected insert rolled back: no second session or token.
    expect(mem.refreshTokens.size).toBe(1);
    expect(await mem.store.listSessions({
      identityId: first!.session.identityId,
      currentSessionId: first!.session.id,
      now,
      limit: 10,
    })).toMatchObject({ sessions: [{ id: first!.session.id }] });

    // A fresh hash still creates cleanly.
    expect(await create("hash-fresh")).not.toBeNull();
    expect(mem.refreshTokens.size).toBe(2);
  });

  it("rejects a rotation onto an existing hash, presented token untouched", async () => {
    const { mem, create } = setup();
    const first = await create("hash-a");
    const second = await create("hash-b");
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    const idleBefore = (await mem.store.getSession(first!.session.id))!
      .idleExpiresAt;

    // Rotating the first token onto the second token's hash conflicts
    // with the unique index, so the double throws instead of writing
    // state Postgres cannot hold.
    await expect(mem.store.rotateRefreshToken({
      presentedId: first!.refreshToken.id,
      newTokenHash: "hash-b",
      now,
      expect: "current",
      idleExpiresAt: new Date(now.getTime() + 90_000),
    })).rejects.toThrow("auth_refresh_tokens_token_hash_uidx");

    // Rollback parity: presented token not marked used, session idle
    // window unmoved, no new token row.
    const presented = await mem.store.getRefreshToken(first!.refreshToken.id);
    expect(presented?.usedAt).toBeNull();
    expect((await mem.store.getSession(first!.session.id))?.idleExpiresAt)
      .toEqual(idleBefore);
    expect(mem.refreshTokens.size).toBe(2);

    // The same rotation with a fresh hash succeeds afterwards.
    const rotated = await mem.store.rotateRefreshToken({
      presentedId: first!.refreshToken.id,
      newTokenHash: "hash-c",
      now,
      expect: "current",
      idleExpiresAt: new Date(now.getTime() + 90_000),
    });
    expect(rotated?.tokenHash).toBe("hash-c");
    expect(mem.refreshTokens.size).toBe(3);
  });
});
