import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { hashPassword } from "../crypto/password.js";
import { createAuthService } from "../service.js";
import {
  createDrizzleAuthStore, createDrizzleOtpStore, createDrizzleSignUpStore, uuidv7,
} from "./store.js";

// Race proof for the drizzle adapters (plan 4.1-4.3). Runs only when
// DATABASE_URL points at a migrated database: the CI Postgres job
// migrates the real schema and then runs this file. Without a database
// the suite skips, the way scripts/test-postgres.mjs does, so a
// checkout with no Postgres stays green.
//
// Each case is written so that removing the guard makes it fail:
// - the throttle cap lives in the WHERE of the conflict branch, so
//   without it every concurrent caller is admitted;
// - markVerified's WHERE makes exactly one concurrent verify win;
// - rotation's WHERE makes exactly one concurrent rotation of the same
//   token return a row;
// - the sign-up transaction relies on the unique index rather than a
//   pre-check, so without it both callers create an identity.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

withDatabase("drizzle store races against Postgres", () => {
  let client: Client;
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;

  beforeAll(async () => {
    // A Pool, not a single Client: every transaction needs its own
    // connection, or the "concurrent" calls queue on one connection and
    // the race never happens - which is how the first version of this
    // file passed three races that were not races at all (run
    // 51761457203).
    pool = new Pool({ connectionString: url });
    db = drizzle(pool);
    client = new Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await pool.end();
  });

  beforeEach(async () => {
    // The tables are the migrated schema; truncating is the cheapest way
    // to give every case an empty database without re-migrating.
    await client.query(`truncate table
      auth_audit_events, auth_throttle, auth_otp_challenges, auth_refresh_tokens,
      auth_sessions, auth_password_credentials, auth_identity_identifiers, auth_identities
      restart identity cascade`);
  });

  // Plan 4.4: a reset or a removal spends the proof's challenge inside its
  // transaction, so a direct store test has to seed the row the spend matches.
  async function seedChallenge(purpose: "FORGET_PASSWORD" | "REAUTHENTICATE", hmac: string) {
    const id = uuidv7();
    await client.query(
      `insert into auth_otp_challenges
         (id, purpose, identifier_hmac, code_hmac, key_version, max_attempts, expires_at, verified_at)
       values ($1, $2, $3, 'code-hmac', 1, 5, now() + interval '15 minutes', now())`,
      [id, purpose, hmac],
    );
    return { challengeId: id, purpose, identifierHmac: hmac };
  }

  it("admits exactly cap concurrent throttle reservations, never one more", async () => {
    const store = createDrizzleAuthStore(db as never);
    const windowStart = new Date("2026-12-25T00:00:00Z");
    const attempts = 8;
    const cap = 5;

    const results = await Promise.all(
      Array.from({ length: attempts }, () => store.reserveThrottle("ip", "key-1", windowStart, cap)),
    );

    expect(results.filter(Boolean)).toHaveLength(cap);
    const { rows } = await client.query("select count from auth_throttle where key_hmac = 'key-1'");
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(cap);
  });

  it("lets exactly one of two concurrent verifies move a challenge", async () => {
    const otp = createDrizzleOtpStore(db as never);
    const now = new Date("2026-12-25T00:00:00Z");
    const created = await otp.createChallenge({
      id: "11111111-1111-4111-8111-111111111111",
      purpose: "SIGN_UP",
      identifierHmac: "hmac-1",
      codeHmac: "code-1",
      keyVersion: 1,
      identityId: null,
      sessionId: null,
      maxAttempts: 5,
      expiresAt: new Date(now.getTime() + 600_000),
      now,
      cooldownSeconds: 0,
    });
    if (created.kind !== "created") throw new Error("seed challenge was refused");
    const challenge = created.challenge;
    expect(challenge.id).toBe("11111111-1111-4111-8111-111111111111");

    const [a, b] = await Promise.all([
      otp.markVerified(challenge.id, now),
      otp.markVerified(challenge.id, now),
    ]);

    expect([a, b].filter(Boolean)).toHaveLength(1);
  });

  it("consumeProof requires the bound identity and session, once (#412)", async () => {
    const otp = createDrizzleOtpStore(db as never);
    const now = new Date("2026-12-25T00:00:00Z");
    const owner = await seedIdentity(client);
    const other = await seedIdentity(client);
    const sessionId = uuidv7();
    await client.query(
      `insert into auth_sessions
         (id, identity_id, platform, authenticated_at, idle_expires_at, absolute_expires_at)
       values ($1, $2, 'web', $3, $4, $5)`,
      [sessionId, owner, now, new Date(now.getTime() + 60_000), new Date(now.getTime() + 120_000)],
    );
    const seedVerified = async (input: {
      identityId: string | null; sessionId: string | null; hmac: string;
      purpose?: "REAUTHENTICATE" | "FORGET_PASSWORD";
    }) => {
      const id = uuidv7();
      await client.query(
        `insert into auth_otp_challenges
           (id, purpose, identifier_hmac, code_hmac, key_version, identity_id, session_id,
            max_attempts, expires_at, verified_at)
         values ($1, $5, $2, 'code-hmac', 1, $3, $4, 5,
                 now() + interval '15 minutes', now())`,
        [id, input.hmac, input.identityId, input.sessionId,
         input.purpose ?? "REAUTHENTICATE"],
      );
      return id;
    };
    const consumedAt = async (id: string) => {
      const { rows } = await client.query(
        "select consumed_at from auth_otp_challenges where id = $1", [id],
      );
      return rows[0].consumed_at;
    };

    // Identity+session bound: cross-identity, omitted session, wrong
    // session and wrong purpose all match no row and spend nothing.
    const bound = await seedVerified({ identityId: owner, sessionId, hmac: "hmac-412-bound" });
    expect(await otp.consumeProof({
      id: bound, purpose: "REAUTHENTICATE", identityId: other, sessionId, now,
    })).toBe(false);
    expect(await otp.consumeProof({
      id: bound, purpose: "REAUTHENTICATE", identityId: owner, sessionId: null, now,
    })).toBe(false);
    expect(await otp.consumeProof({
      id: bound, purpose: "REAUTHENTICATE", identityId: owner, sessionId: uuidv7(), now,
    })).toBe(false);
    expect(await otp.consumeProof({
      id: bound, purpose: "FORGET_PASSWORD", identityId: owner, sessionId, now,
    })).toBe(false);
    expect(await consumedAt(bound)).toBeNull();
    // The exact binding spends it, exactly once: replay is refused.
    expect(await otp.consumeProof({
      id: bound, purpose: "REAUTHENTICATE", identityId: owner, sessionId, now,
    })).toBe(true);
    expect(await otp.consumeProof({
      id: bound, purpose: "REAUTHENTICATE", identityId: owner, sessionId, now,
    })).toBe(false);

    // Re-auth without a stored session fails closed (plan 4.4, gate
    // F1): presenting a session cannot spend it, and neither can the
    // sessionless (identity, no session) binding - null/null is not
    // the session binding re-auth requires. It stays unconsumed.
    const noSession = await seedVerified({
      identityId: owner, sessionId: null, hmac: "hmac-412-no-session",
    });
    expect(await otp.consumeProof({
      id: noSession, purpose: "REAUTHENTICATE", identityId: owner, sessionId, now,
    })).toBe(false);
    expect(await otp.consumeProof({
      id: noSession, purpose: "REAUTHENTICATE", identityId: other, sessionId: null, now,
    })).toBe(false);
    expect(await otp.consumeProof({
      id: noSession, purpose: "REAUTHENTICATE", identityId: owner, sessionId: null, now,
    })).toBe(false);
    expect(await consumedAt(noSession)).toBeNull();

    // A purpose that permits no session binding keeps null/null: an
    // identity-bound FORGET_PASSWORD challenge with no session spends
    // for its identity presenting none, exactly once.
    const forget = await seedVerified({
      identityId: owner, sessionId: null, hmac: "hmac-412-forget-no-session",
      purpose: "FORGET_PASSWORD",
    });
    expect(await otp.consumeProof({
      id: forget, purpose: "FORGET_PASSWORD", identityId: owner, sessionId, now,
    })).toBe(false);
    expect(await otp.consumeProof({
      id: forget, purpose: "FORGET_PASSWORD", identityId: owner, sessionId: null, now,
    })).toBe(true);
    expect(await otp.consumeProof({
      id: forget, purpose: "FORGET_PASSWORD", identityId: owner, sessionId: null, now,
    })).toBe(false);

    // Identity-less challenge (sign-up shape): no presented identity can
    // spend it through the generic operation. FORGET_PASSWORD permits no
    // session binding, so only the identity predicate can refuse this
    // row - the re-auth session guard cannot mask a missing identity
    // guard here (gate F3).
    const unbound = await seedVerified({
      identityId: null, sessionId: null, hmac: "hmac-412-unbound",
      purpose: "FORGET_PASSWORD",
    });
    expect(await otp.consumeProof({
      id: unbound, purpose: "FORGET_PASSWORD", identityId: owner, sessionId: null, now,
    })).toBe(false);
    expect(await consumedAt(unbound)).toBeNull();
  });

  it("serialises two concurrent sends for one identifier on the cooldown", async () => {
    // The cooldown is atomic (plan 4.4). Two sends that arrive together are
    // serialised on the identifier lock: the winner creates the challenge,
    // the loser gets the answer a sequential second click gets - too_soon -
    // and neither a second pending row nor a 23505 out of the partial unique
    // index can happen. Before the lock the check was read-then-create, so
    // both sends passed it and the second insert died (run 51937230017).
    const otp = createDrizzleOtpStore(db as never);
    const now = new Date("2026-12-25T00:00:00Z");
    const input = (id: string) => ({
      id,
      purpose: "SIGN_UP" as const,
      identifierHmac: "hmac-send-race",
      codeHmac: `code-${id}`,
      keyVersion: 1,
      identityId: null,
      sessionId: null,
      maxAttempts: 5,
      expiresAt: new Date(now.getTime() + 600_000),
      now,
      cooldownSeconds: 60,
    });

    const results = await Promise.allSettled([
      otp.createChallenge(input("22222222-2222-4222-8222-222222222222")),
      otp.createChallenge(input("33333333-3333-4333-8333-333333333333")),
    ]);

    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const outcomes = results
      .map((r) => (r as PromiseFulfilledResult<{ kind: string }>).value.kind)
      .sort();
    expect(outcomes).toEqual(["created", "too_soon"]);

    const { rows } = await client.query(
      `select id from auth_otp_challenges
        where identifier_hmac = 'hmac-send-race' and verified_at is null and consumed_at is null`,
    );
    expect(rows).toHaveLength(1);
  });

  it("rotates a refresh token exactly once under concurrency", async () => {
    const store = createDrizzleAuthStore(db as never);
    const now = new Date("2026-12-25T00:00:00Z");

    const created = await store.createSession({
      identityId: await seedIdentity(client),
      expectedSecurityVersion: 1,
      platform: "web",
      idleExpiresAt: new Date(now.getTime() + 60_000),
      absoluteExpiresAt: new Date(now.getTime() + 120_000),
      ip: null,
      userAgent: "test",
      refreshTokenHash: "hash-presented",
    });
    expect(created).not.toBeNull();
    const presented = created!.refreshToken;

    const [a, b] = await Promise.all([
      store.rotateRefreshToken({
        presentedId: presented.id, newTokenHash: "hash-a", now, expect: "current",
        idleExpiresAt: new Date(now.getTime() + 60_000),
      }),
      store.rotateRefreshToken({
        presentedId: presented.id, newTokenHash: "hash-b", now, expect: "current",
        idleExpiresAt: new Date(now.getTime() + 60_000),
      }),
    ]);

    const winners = [a, b].filter((r) => r !== null);
    expect(winners).toHaveLength(1);
    const { rows } = await client.query("select token_hash from auth_refresh_tokens where parent_id = $1", [presented.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toBe(winners[0]!.tokenHash);
  });

  it("refuses a session for a suspended identity, and for a stale security version", async () => {
    // Not a concurrency case: these are the two re-checks createSession
    // owes inside its row lock (ports.ts). Each is a separate database
    // state, so a store that dropped the check would still pass a test
    // that only raced two callers.
    const store = createDrizzleAuthStore(db as never);
    const now = new Date("2026-12-25T00:00:00Z");
    const identityId = await seedIdentity(client);
    const input = {
      identityId,
      expectedSecurityVersion: 1,
      platform: "web" as const,
      idleExpiresAt: new Date(now.getTime() + 60_000),
      absoluteExpiresAt: new Date(now.getTime() + 120_000),
      ip: null,
      userAgent: "test",
      refreshTokenHash: "hash-suspended",
    };

    await store.setIdentityStatus(identityId, "suspended", now);
    expect(await store.createSession(input)).toBeNull();

    await store.setIdentityStatus(identityId, "active", now);
    await client.query("update auth_identities set security_version = 2 where id = $1", [identityId]);
    expect(await store.createSession(input)).toBeNull();

    // And the happy path still works at the version it expects.
    expect(await store.createSession({ ...input, expectedSecurityVersion: 2 })).not.toBeNull();
  });

  it("refuses a password write when the security version moved", async () => {
    // The rehash-on-sign-in path (ports.ts updatePasswordHash): a rehash
    // of the old password must not land after a reset bumped the version.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    await client.query(
      "insert into auth_password_credentials (identity_id, hash) values ($1, 'old')",
      [identityId],
    );

    expect(await store.updatePasswordHash(identityId, "rehash", 1)).toBe(true);
    await client.query("update auth_identities set security_version = 2 where id = $1", [identityId]);
    expect(await store.updatePasswordHash(identityId, "stale-rehash", 1)).toBe(false);
    const { rows } = await client.query("select hash from auth_password_credentials where identity_id = $1", [identityId]);
    expect(rows[0].hash).toBe("rehash");
  });

  it("records last_active_at on refresh, in the column migration 0001 adds", async () => {
    // The service wraps touchLastActive in .catch(() => undefined), so a
    // no-op adapter is invisible everywhere else: this is the only place
    // that can tell a real write from a swallowed failure.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const now = new Date("2026-12-25T00:00:00Z");

    await store.touchLastActive(identityId, now);

    const { rows } = await client.query(
      "select last_active_at from auth_identities where id = $1",
      [identityId],
    );
    expect(rows[0].last_active_at).not.toBeNull();
    expect(new Date(rows[0].last_active_at).toISOString()).toBe(now.toISOString());
  });

  it("sign-in through the service moves last_active_at in Postgres; failure does not (#444)", async () => {
    // Gate N1 on PR #442: the case above proves touchLastActive writes
    // the column, and the memory unit test proves sign-in calls it, but
    // nothing proved the sign-in call site against the real adapter.
    // Removing the touchLastActive call from signIn must fail here:
    // the column would stay at the seeded old value.
    const identityId = await seedIdentity(client);
    const old = new Date("2026-12-01T00:00:00.000Z");
    const at = new Date("2027-01-01T21:00:00.000Z");
    await client.query(
      "update auth_identities set last_sign_in_at = $2, last_active_at = $2 where id = $1",
      [identityId, old],
    );
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at)
       values ($1, $2, 'email', 'last-active-pg@example.com', true, now())`,
      [uuidv7(), identityId],
    );
    await client.query(
      "insert into auth_password_credentials (identity_id, hash) values ($1, $2)",
      [identityId, await hashPassword("correct-horse-9")],
    );
    const service = createAuthService({
      store: createDrizzleAuthStore(db as never),
      keys: {
        identifierHmacKey: "test-hmac-key", keyVersion: 1,
        accessTokenKey: "test-signing-key", accessTokenKid: "k1",
      },
      now: () => at,
    });
    const read = async () => {
      const { rows } = await client.query(
        "select last_sign_in_at, last_active_at from auth_identities where id = $1",
        [identityId],
      );
      return {
        lastSignInAt: new Date(rows[0].last_sign_in_at).toISOString(),
        lastActiveAt: new Date(rows[0].last_active_at).toISOString(),
      };
    };

    const failed = await service.signIn({
      identifier: "last-active-pg@example.com", password: "wrong-password",
      platform: "web", ip: null, userAgent: "test",
    });
    expect(failed.ok).toBe(false);
    expect(await read()).toEqual({
      lastSignInAt: old.toISOString(), lastActiveAt: old.toISOString(),
    });

    const result = await service.signIn({
      identifier: "last-active-pg@example.com", password: "correct-horse-9",
      platform: "web", ip: null, userAgent: "test",
    });
    expect(result.ok).toBe(true);
    expect(await read()).toEqual({
      lastSignInAt: at.toISOString(), lastActiveAt: at.toISOString(),
    });
  });

  it("lists an identity's sessions newest first and never another identity's", async () => {
    // S3: the list is keyed on identity in the SQL itself, so a caller
    // cannot see another account's devices even if a service ever passed
    // the wrong id. Ordering is newest first and is the store's.
    const store = createDrizzleAuthStore(db as never);
    const mine = await seedIdentity(client);
    const theirs = await seedIdentity(client);
    const insert = (id: string, identityId: string, createdAt: string) =>
      client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($1, $2, 'web', $3, $4, $5, $3)`,
        [
          id, identityId, createdAt,
          new Date(Date.parse(createdAt) + 3_600_000).toISOString(),
          new Date(Date.parse(createdAt) + 86_400_000).toISOString(),
        ],
      );
    await insert("11111111-1111-4111-8111-111111111111", mine, "2026-12-25T00:00:00Z");
    await insert("22222222-2222-4222-8222-222222222222", mine, "2026-12-25T01:00:00Z");
    await insert("33333333-3333-4333-8333-333333333333", theirs, "2026-12-25T02:00:00Z");

    const { sessions: rows } = await store.listSessions({
      identityId: mine,
      currentSessionId: "44444444-4444-4444-8444-444444444444",
      now: new Date("2026-12-25T00:30:00Z"),
      limit: 10,
    });
    expect(rows.map((row) => row.id)).toEqual([
      "22222222-2222-4222-8222-222222222222",
      "11111111-1111-4111-8111-111111111111",
    ]);
    expect(rows.every((row) => row.identityId === mine)).toBe(true);
  });

  it("keeps a live session on the page past the cap and orders ties deterministically", async () => {
    // #230 review B4: with `created_at desc limit 20` over live and dead
    // rows alike, twenty newer revoked rows pushed the caller's own live
    // session off the page - still valid, still unrevocable through the
    // API. Live-first ordering plus the current-session guarantee keeps
    // it, and the id tiebreaker makes the page a total order.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const insert = (forIdentity: string, id: string, createdAt: string, revoked: boolean) =>
      client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, revoked_at, revoke_reason, created_at
         ) values ($1, $2, 'web', $3, $4, $5, $6, $7, $3)`,
        [
          id, forIdentity, createdAt,
          new Date(Date.parse(createdAt) + 3_600_000).toISOString(),
          new Date(Date.parse(createdAt) + 86_400_000).toISOString(),
          revoked ? new Date(Date.parse(createdAt) + 60_000).toISOString() : null,
          revoked ? "revoked_by_user" : null,
        ],
      );

    const liveId = "99999999-9999-4999-8999-999999999999";
    await insert(identityId, liveId, "2026-12-25T00:00:00Z", false);
    for (let i = 1; i <= 24; i += 1) {
      const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
      const createdAt = new Date(Date.parse("2026-12-25T01:00:00Z") + i * 60_000).toISOString();
      await insert(identityId, id, createdAt, true);
    }

    const now = new Date("2026-12-25T03:00:00Z");
    const page = await store.listSessions({
      identityId, currentSessionId: liveId, now, limit: 20,
    });
    expect(page.sessions).toHaveLength(20);
    expect(page.sessions[0]?.id).toBe(liveId);
    expect(page.truncated).toBe(true);

    // Ties: identical created_at rows come back in one fixed order, so a
    // client paging twice cannot see one twice or miss one.
    const tie = await seedIdentity(client);
    await insert(tie, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "2026-12-25T00:00:00Z", false);
    await insert(tie, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "2026-12-25T00:00:00Z", false);
    const read = () => store.listSessions({
      identityId: tie,
      currentSessionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      now, limit: 20,
    });
    const firstRead = await read();
    const secondRead = await read();
    expect(firstRead.sessions.map((row) => row.id)).toEqual([
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    ]);
    expect(secondRead.sessions.map((row) => row.id))
      .toEqual(firstRead.sessions.map((row) => row.id));
    expect(firstRead.truncated).toBe(false);
  });

  it("audits the first revoke and nothing on the repeat", async () => {
    // S3 external review 8106998266: the audit used to be written after
    // the revoke, from a separate call, so a retry could audit the same
    // revocation twice. Here the first call revokes and audits; the
    // second finds the row already revoked and writes nothing.
    //
    // This case proves idempotence only. Two sequential calls cannot
    // prove the revoke and its audit share a transaction - an
    // implementation that committed the UPDATE and wrote the audit on a
    // second connection passes it - so the transaction itself is proved
    // by the failure-injection case below (external review 8107375734).
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const sessionId = "44444444-4444-4444-8444-444444444444";
    await client.query(
      `insert into auth_sessions (
         id, identity_id, platform, authenticated_at,
         idle_expires_at, absolute_expires_at, created_at
       ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
      [sessionId, identityId],
    );
    const now = new Date("2026-12-27T00:00:00Z");
    const event = {
      eventType: "auth.sign_out", outcome: "success" as const,
      subjectIdentityId: identityId, sessionId,
      ipAddress: null, userAgent: null, requestId: null,
      metadata: { scope: "one" },
    };

    const first = await store.revokeSessionAudited({
      identityId, sessionId, reason: "revoked_by_user", now, event,
    });
    expect(first).toBe("revoked");
    const second = await store.revokeSessionAudited({
      identityId, sessionId, reason: "revoked_by_user", now, event,
    });
    expect(second).toBe("already");

    const audits = await client.query(
      "select count(*)::int as n from auth_audit_events where event_type = 'auth.sign_out'",
    );
    expect(audits.rows[0].n).toBe(1);
    const revoked = await client.query(
      "select revoked_at, revoke_reason from auth_sessions where id = $1",
      [sessionId],
    );
    expect(revoked.rows[0].revoked_at).not.toBeNull();
    expect(revoked.rows[0].revoke_reason).toBe("revoked_by_user");
  });

  it("rolls the revocations back when the audit insert fails, so neither survives alone", async () => {
    // External review 8107375734 P0: the case above runs the store twice
    // and counts final rows, which a revoke committed on one connection
    // and audited on another would also pass. Here the audit insert is
    // made to fail inside Postgres itself: the revocations must be gone
    // with it, and no session may be left revoked without its row.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const ids = [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
    ];
    for (const id of ids) {
      await client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
        [id, identityId],
      );
    }

    await client.query(`
      create or replace function auth_audit_inject_failure() returns trigger
      language plpgsql as $$
      begin
        raise exception 'audit failure injected';
      end $$`);
    await client.query(
      "drop trigger if exists auth_audit_inject_failure on auth_audit_events");
    await client.query(`
      create trigger auth_audit_inject_failure before insert on auth_audit_events
      for each row when (new.metadata->>'inject_failure' = 'true')
      execute function auth_audit_inject_failure()`);

    try {
      await expect(store.revokeAllSessionsAudited({
        identityId,
        reason: "sign_out_all",
        now: new Date("2026-12-25T00:10:00Z"),
        event: {
          eventType: "auth.sign_out", outcome: "success",
          subjectIdentityId: identityId, ipAddress: null, userAgent: null,
          requestId: null, metadata: { scope: "all", inject_failure: "true" },
        },
      })).rejects.toThrow(/audit failure injected/);

      // Both halves are gone: no session was left revoked, no audit row
      // survived on its own.
      const sessions = await client.query(
        "select revoked_at from auth_sessions where identity_id = $1", [identityId]);
      expect(sessions.rows).toHaveLength(ids.length);
      expect(sessions.rows.every((row) => row.revoked_at === null)).toBe(true);
      const audits = await client.query("select count(*)::int as n from auth_audit_events");
      expect(audits.rows[0].n).toBe(0);
    } finally {
      await client.query("drop trigger if exists auth_audit_inject_failure on auth_audit_events");
      await client.query("drop function if exists auth_audit_inject_failure()");
    }
  });

  it("revokes once when two Postgres transactions contend for the same session", async () => {
    // Same P0: the memory-store concurrency case and a sequential double
    // call never put two Postgres transactions on one row. Here a third
    // connection holds the row lock, two real store transactions block on
    // it - read from pg_stat_activity while they wait, so the overlap is
    // observed and not assumed - and only the winner audits.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const sessionId = "55555555-5555-4555-8555-555555555555";
    await client.query(
      `insert into auth_sessions (
         id, identity_id, platform, authenticated_at,
         idle_expires_at, absolute_expires_at, created_at
       ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
      [sessionId, identityId],
    );

    const holder = new Client({ connectionString: url });
    await holder.connect();
    const holderPid = Number(
      (await holder.query("select pg_backend_pid() as pid")).rows[0].pid,
    );
    const revoke = () => store.revokeSessionAudited({
      identityId, sessionId, reason: "revoked_by_user",
      now: new Date("2026-12-27T00:00:00Z"),
      event: {
        eventType: "auth.sign_out", outcome: "success",
        subjectIdentityId: identityId, sessionId,
        ipAddress: null, userAgent: null, requestId: null,
        metadata: { scope: "one" },
      },
    });

    let calls: Array<Promise<"revoked" | "already" | "missing">> = [];
    try {
      await holder.query("begin");
      await holder.query("select id from auth_sessions where id = $1 for update", [sessionId]);

      // What makes a waiter count mean "blocked on this session": the
      // table holds exactly one row, the target, and the holder is the
      // only transaction holding a lock on it.
      const rows = await client.query("select count(*)::int as n from auth_sessions");
      expect(rows.rows[0].n).toBe(1);
      const held = await client.query(
        `select count(*)::int as n from pg_locks l
          where l.pid = $1 and l.granted
            and l.relation = 'auth_sessions'::regclass`,
        [holderPid],
      );
      expect(held.rows[0].n).toBeGreaterThan(0);

      calls = [revoke(), revoke()];
      await expect(waitForRevokeLockWaiters(client, holderPid, 2)).resolves.toBe(true);

      await holder.query("commit");
      const outcomes = await Promise.all(calls);
      expect(outcomes.sort()).toEqual(["already", "revoked"]);

      const audits = await client.query(
        "select count(*)::int as n from auth_audit_events where session_id = $1", [sessionId]);
      expect(audits.rows[0].n).toBe(1);
      const row = await client.query(
        "select revoked_at from auth_sessions where id = $1", [sessionId]);
      expect(row.rows[0].revoked_at).not.toBeNull();
    } finally {
      // Release the lock and drain both calls even when an assertion above
      // failed, so a red case cannot leave the pool holding connections and
      // turn every later case in this file into a timeout.
      await holder.query("rollback").catch(() => undefined);
      await Promise.allSettled(calls);
      await holder.end();
    }
  });

  it("creates one account when two sign-ups race for the same identifier", async () => {
    const signUp = createDrizzleSignUpStore(db as never);
    const otp = createDrizzleOtpStore(db as never);
    const now = new Date("2026-12-25T00:00:00Z");
    const identifierHmac = "hmac-signup";

    // Two verified, unconsumed challenges for the same identifier: the
    // partial unique index only covers pending rows, so a verified row
    // does not hold the slot.
    for (const id of ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"]) {
      await otp.createChallenge({
        id, purpose: "SIGN_UP", identifierHmac, codeHmac: `code-${id}`,
        keyVersion: 1, identityId: null, sessionId: null, maxAttempts: 5,
        expiresAt: new Date(now.getTime() + 900_000), now,
        // Seeding two challenges for one identifier: the cooldown is the
        // service's rule, not the fixture's.
        cooldownSeconds: 0,
      });
      await otp.markVerified(id, now);
    }

    const base = {
      account: {
        identifierType: "email" as const,
        identifierNormalised: "race@example.com",
        passwordHash: "hash",
        platform: "web" as const,
        idleExpiresAt: new Date(now.getTime() + 60_000),
        absoluteExpiresAt: new Date(now.getTime() + 120_000),
        refreshTokenHash: "refresh",
        ip: null,
        userAgent: "test",
      },
      audit: { keyVersion: 1, requestId: null, metadata: {} },
      now,
    };

    const [a, b] = await Promise.all([
      signUp.redeemSignUp({ ...base, proof: { challengeId: "22222222-2222-4222-8222-222222222222", purpose: "SIGN_UP", identifierHmac } }),
      signUp.redeemSignUp({ ...base, proof: { challengeId: "33333333-3333-4333-8333-333333333333", purpose: "SIGN_UP", identifierHmac } }),
    ]);

    const kinds = [a.kind, b.kind].sort();
    expect(kinds).toEqual(["created", "duplicate"]);

    const identities = await client.query("select count(*)::int as n from auth_identities");
    expect(identities.rows[0].n).toBe(1);
    const identifiers = await client.query("select count(*)::int as n from auth_identity_identifiers");
    expect(identifiers.rows[0].n).toBe(1);

    // Both proofs are spent: the duplicate attempt still commits its
    // consume (ruled behaviour, a surviving proof would be a guessing
    // surface for an identifier that exists).
    const consumed = await client.query(
      "select count(*)::int as n from auth_otp_challenges where consumed_at is not null",
    );
    expect(consumed.rows[0].n).toBe(2);

    // Ordered in the test, not by SQL: audit_outcome is an enum, and
    // Postgres sorts enums by declaration order ("success", "failure"),
    // not lexically - which is what caught the first version of this
    // assertion (run 51761827182).
    const audits = await client.query(
      "select outcome, metadata from auth_audit_events where event_type = 'auth.sign_up'",
    );
    expect(audits.rows).toHaveLength(2);
    expect(audits.rows.map((r) => r.outcome as string).sort()).toEqual(["failure", "success"]);
    const failure = audits.rows.find((r) => r.outcome === "failure");
    expect(failure.metadata.reason).toBe("duplicate");
  });
  it("moves the session's idle expiry on rotation, clamped to the absolute expiry", async () => {
    // 6A sliding expiry. The rotation transaction has to move
    // idle_expires_at: an adapter that rotates the token and leaves the
    // session alone turns the idle TTL into a fixed one. The second part
    // is the clamp - the service clamps, and the adapter clamps again
    // with least(), because the schema check would otherwise refuse the
    // write and lose the rotation.
    const store = createDrizzleAuthStore(db as never);
    const now = new Date("2026-12-25T00:00:00Z");
    const created = await store.createSession({
      identityId: await seedIdentity(client),
      expectedSecurityVersion: 1,
      platform: "web",
      idleExpiresAt: new Date(now.getTime() + 60_000),
      absoluteExpiresAt: new Date(now.getTime() + 120_000),
      ip: null,
      userAgent: "test",
      refreshTokenHash: "hash-first",
    });
    expect(created).not.toBeNull();

    const slid = await store.rotateRefreshToken({
      presentedId: created!.refreshToken.id, newTokenHash: "hash-second", now,
      expect: "current", idleExpiresAt: new Date(now.getTime() + 90_000),
    });
    expect(slid).not.toBeNull();
    let session = await store.getSession(created!.session.id);
    expect(session?.idleExpiresAt.toISOString()).toBe(
      new Date(now.getTime() + 90_000).toISOString(),
    );

    const clamped = await store.rotateRefreshToken({
      presentedId: slid!.id, newTokenHash: "hash-third", now,
      expect: "current", idleExpiresAt: new Date(now.getTime() + 600_000),
    });
    expect(clamped).not.toBeNull();
    session = await store.getSession(created!.session.id);
    expect(session?.idleExpiresAt.getTime()).toBe(session?.absoluteExpiresAt.getTime());
  });

  it("does not resolve a tombstoned identifier, and resolves the live one that replaced it", async () => {
    // H1 makes the uniques partial, so a tombstoned value can be claimed
    // again. That makes the lookup's own filter load-bearing: without it
    // sign-in for the new account can resolve to the erased one.
    const store = createDrizzleAuthStore(db as never);
    const value = "tombstoned@example.com";
    const erased = await seedIdentity(client);
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at, tombstoned_until)
       values ($1, $2, 'email', $3, false, now(), now())`,
      [uuidv7(), erased, value],
    );

    // Only a tombstoned row: the lookup must find nothing.
    expect(await store.findIdentifier("email", value)).toBeNull();

    const live = await seedIdentity(client);
    await client.query("update auth_identities set last_active_at = now() where id = $1", [live]);
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at)
       values ($1, $2, 'email', $3, true, now())`,
      [uuidv7(), live, value],
    );

    const found = await store.findIdentifier("email", value);
    expect(found?.identity.id).toBe(live);
    // The same query carries last_active_at: a lookup that forgot it left
    // Identity.lastActiveAt null on every sign-in path.
    expect(found?.identity.lastActiveAt).toBeInstanceOf(Date);
  });

  it("keeps the last verified identifier when two removals race", async () => {
    // The S3 criterion: the last sign-in method cannot be removed under
    // parallel requests. Two verified identifiers, two concurrent
    // removals, one per identifier. Without the per-identity advisory
    // lock both transactions read a count of two under READ COMMITTED and
    // both delete, leaving the identity with no way to sign in - so
    // removing the lock from removeIdentifierGuarded must make this fail
    // with two "removed" and zero rows left.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    // Two verified identifiers, neither primary, and no primary row at all:
    // the schema requires a primary to be verified, so an unverified primary
    // cannot exist, and a verified one would be refused by the primary rule
    // (review finding 4) for a reason that has nothing to do with this race.
    // With no primary in play the only thing that can decide the outcome is the
    // per-identity advisory lock.
    const ids = [uuidv7(), uuidv7()];
    for (const [index, id] of ids.entries()) {
      await client.query(
        `insert into auth_identity_identifiers
           (id, identity_id, type, value_normalised, is_primary, verified_at)
         values ($1, $2, 'email', $3, false, now())`,
        [id, identityId, `race-${index}@example.com`],
      );
    }

    const event = {
      eventType: "auth.identifier_removed", outcome: "success" as const,
      subjectIdentityId: identityId, ipAddress: null, userAgent: null,
      requestId: null,
    };
    const proofs = await Promise.all(
      ids.map((_, index) => seedChallenge("REAUTHENTICATE", `race-hmac-${index}`)),
    );
    const outcomes = await Promise.all(
      ids.map((identifierId, index) =>
        store.removeIdentifierGuarded({
          identityId, identifierId, event,
          proof: proofs[index]!, now: new Date(),
        })),
    );

    // Exactly one removal wins; the other is refused as the last method.
    expect(outcomes.filter((o) => o === "removed")).toHaveLength(1);
    expect(outcomes.filter((o) => o === "last")).toHaveLength(1);

    const left = await client.query(
      "select id from auth_identity_identifiers where identity_id = $1",
      [identityId],
    );
    // One row left: whichever raced identifier won.
    expect(left.rows).toHaveLength(1);

    // One audit row, for the one removal that happened.
    const audited = await client.query(
      "select count(*)::int as n from auth_audit_events where event_type = 'auth.identifier_removed'",
    );
    expect(audited.rows[0].n).toBe(1);

    // With one verified identifier left, a further removal is refused as the
    // last method and the row stays.
    const remaining = await client.query(
      `select id from auth_identity_identifiers
       where identity_id = $1 and verified_at is not null`,
      [identityId],
    );
    expect(remaining.rows).toHaveLength(1);
    expect(await store.removeIdentifierGuarded({
      identityId, identifierId: String(remaining.rows[0].id), event,
      proof: await seedChallenge("REAUTHENTICATE", "race-hmac-last"), now: new Date(),
    })).toBe("last");
    const after = await client.query(
      "select count(*)::int as n from auth_identity_identifiers where identity_id = $1",
      [identityId],
    );
    expect(after.rows[0].n).toBe(1);
  });

  it("rolls the password change back when the audit insert fails, so neither survives alone", async () => {
    // Criterion 1 says the password write and the revocation are one
    // transaction. A commit on one connection and an audit on another
    // would pass a happy-path test, so the audit insert is made to fail
    // inside Postgres: the password must be unchanged and no session may
    // be left revoked.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    await client.query(
      `insert into auth_password_credentials (identity_id, hash, updated_at)
       values ($1, 'old-hash', now())`,
      [identityId],
    );
    const sessions = [uuidv7(), uuidv7()];
    for (const id of sessions) {
      await client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
        [id, identityId],
      );
    }
    await client.query(`
      create or replace function auth_audit_inject_failure() returns trigger
      language plpgsql as $$
      begin
        raise exception 'audit failure injected';
      end $$`);
    await client.query(
      "drop trigger if exists auth_audit_inject_failure on auth_audit_events");
    await client.query(`
      create trigger auth_audit_inject_failure before insert on auth_audit_events
      for each row when (new.metadata->>'inject_failure' = 'true')
      execute function auth_audit_inject_failure()`);

    try {
      await expect(store.changePasswordRevokingOthers({
        identityId,
        expectedSecurityVersion: 1,
        hash: "new-hash",
        keepSessionId: sessions[0] as string,
        now: new Date("2026-12-25T10:10:00Z"),
        event: {
          eventType: "auth.password_changed", outcome: "success",
          subjectIdentityId: identityId, ipAddress: null, userAgent: null,
          requestId: null, metadata: { inject_failure: "true" },
        },
      })).rejects.toThrow(/audit failure injected/);

      const password = await client.query(
        "select hash from auth_password_credentials where identity_id = $1", [identityId]);
      expect(password.rows[0].hash).toBe("old-hash");
      const live = await client.query(
        "select count(*)::int as n from auth_sessions where identity_id = $1 and revoked_at is null",
        [identityId]);
      expect(live.rows[0].n).toBe(sessions.length);
      const version = await client.query(
        "select security_version from auth_identities where id = $1", [identityId]);
      expect(version.rows[0].security_version).toBe(1);
    } finally {
      await client.query(
        "drop trigger if exists auth_audit_inject_failure on auth_audit_events");
    }
  });

  it("rolls the reset back when the audit insert fails, so neither survives alone", async () => {
    // S3 criterion 1's reset half: the password write and the revocation of
    // every session are one transaction. The audit insert is made to fail
    // inside Postgres, so a split write cannot pass: the password must be
    // unchanged, every session must still be live, and the version must not
    // have moved.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    await client.query(
      `insert into auth_password_credentials (identity_id, hash, updated_at)
       values ($1, 'old-hash', now())`,
      [identityId],
    );
    const sessions = [uuidv7(), uuidv7()];
    for (const id of sessions) {
      await client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
        [id, identityId],
      );
    }
    await client.query(`
      create or replace function auth_audit_inject_failure() returns trigger
      language plpgsql as $$
      begin
        raise exception 'audit failure injected';
      end $$`);
    await client.query(
      "drop trigger if exists auth_audit_inject_failure on auth_audit_events");
    await client.query(`
      create trigger auth_audit_inject_failure before insert on auth_audit_events
      for each row when (new.metadata->>'inject_failure' = 'true')
      execute function auth_audit_inject_failure()`);

    try {
      await expect(store.resetPasswordRevokingAll({
        identityId,
        expectedSecurityVersion: 1,
        hash: "new-hash",
        now: new Date("2026-12-29T19:10:00Z"),
        proof: await seedChallenge("FORGET_PASSWORD", "audit-failure-hmac"),
        event: {
          eventType: "auth.password_reset", outcome: "success",
          subjectIdentityId: identityId, ipAddress: null, userAgent: null,
          requestId: null, metadata: { inject_failure: "true" },
        },
      })).rejects.toThrow(/audit failure injected/);

      const password = await client.query(
        "select hash from auth_password_credentials where identity_id = $1", [identityId]);
      expect(password.rows[0].hash).toBe("old-hash");
      const live = await client.query(
        "select count(*)::int as n from auth_sessions where identity_id = $1 and revoked_at is null",
        [identityId]);
      expect(live.rows[0].n).toBe(sessions.length);
      const version = await client.query(
        "select security_version from auth_identities where id = $1", [identityId]);
      expect(version.rows[0].security_version).toBe(1);
    } finally {
      await client.query(
        "drop trigger if exists auth_audit_inject_failure on auth_audit_events");
    }
  });

  it("revokes every session on a reset and refuses one whose version moved", async () => {
    // A reset keeps nobody signed in, unlike a change, and the second call
    // carries the version the first one consumed: it must answer
    // "version_conflict" and write nothing.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    await client.query(
      `insert into auth_password_credentials (identity_id, hash, updated_at)
       values ($1, 'old-hash', now())`,
      [identityId],
    );
    const sessions = [uuidv7(), uuidv7()];
    for (const id of sessions) {
      await client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
        [id, identityId],
      );
    }
    const event = {
      eventType: "auth.password_reset", outcome: "success",
      subjectIdentityId: identityId, ipAddress: null, userAgent: null, requestId: null,
    } as const;

    const first = await store.resetPasswordRevokingAll({
      identityId, expectedSecurityVersion: 1, hash: "new-hash",
      now: new Date("2026-12-29T19:10:00Z"), event,
      proof: await seedChallenge("FORGET_PASSWORD", "reset-first-hmac"),
    });
    expect(first).toEqual({ revoked: sessions.length });

    const live = await client.query(
      "select count(*)::int as n from auth_sessions where identity_id = $1 and revoked_at is null",
      [identityId]);
    expect(live.rows[0].n).toBe(0);

    const second = await store.resetPasswordRevokingAll({
      identityId, expectedSecurityVersion: 1, hash: "third-hash",
      now: new Date("2026-12-29T19:11:00Z"), event,
      proof: await seedChallenge("FORGET_PASSWORD", "reset-second-hmac"),
    });
    expect(second).toBe("version_conflict");
    const password = await client.query(
      "select hash from auth_password_credentials where identity_id = $1", [identityId]);
    expect(password.rows[0].hash).toBe("new-hash");
  });

  it("lets exactly one of two concurrent password changes win", async () => {
    // The bump is conditional on security_version, so the loser matches
    // no row and writes nothing - no password, no revocation. Without
    // that condition both would revoke and both would report success.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    await client.query(
      `insert into auth_password_credentials (identity_id, hash, updated_at)
       values ($1, 'old-hash', now())`,
      [identityId],
    );
    const sessionId = uuidv7();
    // A second session, so the revocation half of "the loser writes
    // nothing" is actually exercised: with only the caller's session
    // seeded, the revocation statement updates no rows whichever way the
    // race goes.
    const otherSessionId = uuidv7();
    for (const id of [sessionId, otherSessionId]) {
      await client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
        [id, identityId],
      );
    }
    const event = {
      eventType: "auth.password_changed", outcome: "success" as const,
      subjectIdentityId: identityId, ipAddress: null, userAgent: null,
      requestId: null,
    };
    const outcomes = await Promise.all(["hash-a", "hash-b"].map((hash) =>
      store.changePasswordRevokingOthers({
        identityId,
        expectedSecurityVersion: 1,
        hash,
        keepSessionId: sessionId,
        now: new Date("2026-12-25T10:20:00Z"),
        event,
      })));

    expect(outcomes.filter((o) => o !== "version_conflict")).toHaveLength(1);
    expect(outcomes.filter((o) => o === "version_conflict")).toHaveLength(1);
    const stored = await client.query(
      "select hash from auth_password_credentials where identity_id = $1", [identityId]);
    expect(["hash-a", "hash-b"]).toContain(stored.rows[0].hash);
    // Exactly one audit row, and the version moved exactly once: a second
    // call at the original version must now lose, which is what "one
    // winner" means at the row level rather than only at the return-value
    // level.
    const audited = await client.query(
      "select count(*)::int as n from auth_audit_events where event_type = 'auth.password_changed'");
    expect(audited.rows[0].n).toBe(1);
    const version = await client.query(
      "select security_version from auth_identities where id = $1", [identityId]);
    expect(version.rows[0].security_version).toBe(2);
    // Exactly one revocation: the winner revoked the other session, the
    // loser revoked nothing.
    const revoked = await client.query(
      "select id from auth_sessions where identity_id = $1 and revoked_at is not null",
      [identityId]);
    expect(revoked.rows).toHaveLength(1);
    expect(String(revoked.rows[0].id)).toBe(otherSessionId);
  });

  it("refuses the change when the identity is suspended or the caller's session is dead", async () => {
    // The transaction re-checks what requireAuth cannot guarantee by the
    // time it runs: the identity is still active, and the caller's own
    // session is still live. Suspension does not bump the version, so
    // without the status condition the version guard would let a suspended
    // identity's password be changed.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    await client.query(
      `insert into auth_password_credentials (identity_id, hash, updated_at)
       values ($1, 'old-hash', now())`,
      [identityId],
    );
    const keepSessionId = uuidv7();
    const otherSessionId = uuidv7();
    for (const id of [keepSessionId, otherSessionId]) {
      await client.query(
        `insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
        [id, identityId],
      );
    }
    const event = {
      eventType: "auth.password_changed", outcome: "success" as const,
      subjectIdentityId: identityId, ipAddress: null, userAgent: null,
      requestId: null,
    };

    // Suspended, version untouched: refused, nothing written.
    await client.query(
      "update auth_identities set status = 'suspended' where id = $1", [identityId]);
    expect(await store.changePasswordRevokingOthers({
      identityId, expectedSecurityVersion: 1, hash: "new-hash",
      keepSessionId, now: new Date("2026-12-25T10:30:00Z"), event,
    })).toBe("version_conflict");
    const afterSuspend = await client.query(
      "select hash from auth_password_credentials where identity_id = $1", [identityId]);
    expect(afterSuspend.rows[0].hash).toBe("old-hash");

    // Active again, but the caller's own session was revoked meanwhile.
    await client.query(
      "update auth_identities set status = 'active' where id = $1", [identityId]);
    await client.query(
      "update auth_sessions set revoked_at = now(), revoke_reason = 'sign_out' where id = $1",
      [keepSessionId]);
    expect(await store.changePasswordRevokingOthers({
      identityId, expectedSecurityVersion: 1, hash: "new-hash",
      keepSessionId, now: new Date("2026-12-25T10:31:00Z"), event,
    })).toBe("session_dead");

    // Nothing was written in either attempt.
    const password = await client.query(
      "select hash from auth_password_credentials where identity_id = $1", [identityId]);
    expect(password.rows[0].hash).toBe("old-hash");
    const audited = await client.query(
      "select count(*)::int as n from auth_audit_events where event_type = 'auth.password_changed'");
    expect(audited.rows[0].n).toBe(0);
    const live = await client.query(
      "select count(*)::int as n from auth_sessions where identity_id = $1 and revoked_at is null",
      [identityId]);
    expect(live.rows[0].n).toBe(1);
  });

  it("moves the security version when the identity's status changes", async () => {
    // The twin already did this and the store did not, which meant a
    // service test that suspended through the twin was passing on the
    // version guard while production refused on the separate status
    // condition. This case pins the store's half: suspending through
    // setIdentityStatus moves the version, so a password change holding
    // the pre-suspension version is refused by the version alone.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    await client.query(
      `insert into auth_password_credentials (identity_id, hash, updated_at)
       values ($1, 'old-hash', now())`,
      [identityId],
    );
    const keepSessionId = uuidv7();
    await client.query(
      `insert into auth_sessions (
         id, identity_id, platform, authenticated_at,
         idle_expires_at, absolute_expires_at, created_at
       ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
      [keepSessionId, identityId],
    );

    const suspended = await store.setIdentityStatus(
      identityId, "suspended", new Date("2026-12-25T10:40:00Z"));
    expect(suspended?.securityVersion).toBe(2);

    expect(await store.changePasswordRevokingOthers({
      identityId,
      expectedSecurityVersion: 1,
      hash: "new-hash",
      keepSessionId,
      now: new Date("2026-12-25T10:41:00Z"),
      event: {
        eventType: "auth.password_changed", outcome: "success",
        subjectIdentityId: identityId, ipAddress: null, userAgent: null,
        requestId: null,
      },
    })).toBe("version_conflict");

    const password = await client.query(
      "select hash from auth_password_credentials where identity_id = $1", [identityId]);
    expect(password.rows[0].hash).toBe("old-hash");
  });

  it("serialises concurrent audit appends into one linear chain", async () => {
    // Two properties, both checked here because either one alone passes
    // for a broken chain:
    // - linearity: concurrent appends must not take the same predecessor.
    //   Remove the advisory lock and the prev_hash values collide.
    // - coverage: every column is bound, id and occurred_at included, so
    //   this test recomputes each row's hash from the row as stored.
    //   Drop a field from the canonical string and the recomputation
    //   stops matching.
    const store = createDrizzleAuthStore(db as never);
    const writers = 8;
    await Promise.all(
      Array.from({ length: writers }, (_, i) =>
        store.writeAudit({
          eventType: "auth.sign_in",
          outcome: "failure",
          requestId: `req-${i}`,
          metadata: { attempt: i },
        }),
      ),
    );

    const { rows } = await client.query(
      `select id, occurred_at, event_type, outcome, subject_identity_id, session_id,
              identifier_hmac, key_version, ip_address::text as ip_address, user_agent,
              request_id, metadata, prev_hash, row_hash
         from auth_audit_events order by occurred_at asc, id asc`,
    );
    expect(rows).toHaveLength(writers);
    expect(rows[0].prev_hash).toBe("");
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].prev_hash).toBe(rows[i - 1].row_hash);
    }
    const predecessors = rows.slice(1).map((r) => r.prev_hash as string);
    expect(new Set(predecessors).size).toBe(predecessors.length);

    for (const row of rows) {
      const canonical = canonicalJson({
        id: row.id,
        occurredAt: (row.occurred_at as Date).toISOString(),
        eventType: row.event_type,
        outcome: row.outcome,
        subjectIdentityId: row.subject_identity_id,
        sessionId: row.session_id,
        identifierHmac: row.identifier_hmac,
        keyVersion: row.key_version,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        requestId: row.request_id,
        metadata: row.metadata,
      });
      const recomputed = createHash("sha256")
        .update(`${row.prev_hash as string}${canonical}`, "utf8")
        .digest("hex");
      expect(recomputed).toBe(row.row_hash);
    }
  });

  // The add transaction (#403, review finding 2). Every case below is a shape
  // the memory twin cannot prove: the advisory lock, the partial unique index,
  // and a rollback that has to restore a row another statement already changed.

  async function seedSession(identityId: string): Promise<string> {
    const id = uuidv7();
    await client.query(
      `insert into auth_sessions (
         id, identity_id, platform, authenticated_at,
         idle_expires_at, absolute_expires_at, created_at
       ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
      [id, identityId],
    );
    return id;
  }

  function addInput(
    identityId: string,
    sessionId: string,
    valueNormalised: string,
    proof: { challengeId: string; purpose: string; identifierHmac: string },
    now: Date,
  ) {
    return {
      identityId,
      sessionId,
      expectedSecurityVersion: 1,
      type: "email" as const,
      valueNormalised,
      now,
      proof: proof as never,
      event: {
        eventType: "auth.identifier_added", outcome: "success" as const,
        subjectIdentityId: identityId, ipAddress: null, userAgent: null, requestId: null,
      },
      duplicateEvent: {
        eventType: "auth.identifier_added", outcome: "failure" as const,
        subjectIdentityId: identityId, ipAddress: null, userAgent: null, requestId: null,
        metadata: { reason: "duplicate_identifier" },
      },
    };
  }

  it("adds one row when two identities race for the same value, and audits the duplicate", async () => {
    // The locks are per identity, so the two callers here never contend on one
    // lock: the partial unique index decides, and the loser's transaction must
    // still commit its duplicate audit - a rollback would erase the operator's
    // only record of why the caller was told it succeeded.
    const store = createDrizzleAuthStore(db as never);
    const a = await seedIdentity(client);
    const b = await seedIdentity(client);
    const now = new Date("2026-12-31T03:00:00Z");
    const [first, second] = await Promise.all([
      store.addIdentifierGuarded(addInput(a, await seedSession(a), "race@example.test",
        await seedChallenge("REAUTHENTICATE", "race-a-hmac"), now)),
      store.addIdentifierGuarded(addInput(b, await seedSession(b), "race@example.test",
        await seedChallenge("REAUTHENTICATE", "race-b-hmac"), now)),
    ]);
    expect([first.outcome, second.outcome].sort()).toEqual(["added", "duplicate"]);

    const rows = await client.query(
      "select identity_id from auth_identity_identifiers where value_normalised = 'race@example.test'");
    expect(rows.rows).toHaveLength(1);

    const audit = await client.query(
      `select outcome, metadata->>'reason' as reason from auth_audit_events
       where event_type = 'auth.identifier_added'`);
    expect(audit.rows.filter((r) => r.outcome === "success")).toHaveLength(1);
    expect(
      audit.rows.filter((r) => r.outcome === "failure" && r.reason === "duplicate_identifier"),
    ).toHaveLength(1);

    // Both callers paid: the duplicate spends its proof exactly as the add does.
    const unspent = await client.query(
      "select count(*)::int as n from auth_otp_challenges where consumed_at is null");
    expect(unspent.rows[0].n).toBe(0);
  });

  it("admits one add at the ceiling and refuses the other without spending its proof", async () => {
    // Cap is four live identifiers. The count runs under the per-identity lock
    // and before the consume, so the loser writes nothing - no row, no audit,
    // and its challenge still unconsumed. Without the lock both read three.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    for (let i = 0; i < 3; i += 1) {
      await client.query(
        `insert into auth_identity_identifiers (id, identity_id, type, value_normalised, is_primary, verified_at, created_at)
         values ($1, $2, 'email', $3, false, now(), now())`,
        [uuidv7(), identityId, `taken${i}@example.test`],
      );
    }
    const sessionId = await seedSession(identityId);
    const now = new Date("2026-12-31T03:00:00Z");
    const [first, second] = await Promise.all([
      store.addIdentifierGuarded(addInput(identityId, sessionId, "ceiling-a@example.test",
        await seedChallenge("REAUTHENTICATE", "ceiling-a-hmac"), now)),
      store.addIdentifierGuarded(addInput(identityId, sessionId, "ceiling-b@example.test",
        await seedChallenge("REAUTHENTICATE", "ceiling-b-hmac"), now)),
    ]);
    expect([first.outcome, second.outcome].sort()).toEqual(["added", "limit"]);

    const live = await client.query(
      `select count(*)::int as n from auth_identity_identifiers
       where identity_id = $1 and tombstoned_until is null`, [identityId]);
    expect(live.rows[0].n).toBe(4);
    const unspent = await client.query(
      "select count(*)::int as n from auth_otp_challenges where consumed_at is null");
    expect(unspent.rows[0].n).toBe(1);
  });

  it("rolls the add back when the audit insert fails, restoring the proof it consumed", async () => {
    // The consume runs before the insert, so a failed audit has to undo a row
    // that was already changed. Without the transaction the caller would lose
    // its proof and get no identifier - and no record either.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const sessionId = await seedSession(identityId);
    await client.query(`
      create or replace function auth_audit_inject_failure() returns trigger
      language plpgsql as $$
      begin
        raise exception 'audit failure injected';
      end $$`);
    await client.query(
      "drop trigger if exists auth_audit_inject_failure on auth_audit_events");
    await client.query(`
      create trigger auth_audit_inject_failure before insert on auth_audit_events
      for each row when (new.metadata->>'inject_failure' = 'true')
      execute function auth_audit_inject_failure()`);

    try {
      const input = addInput(identityId, sessionId, "rollback@example.test",
        await seedChallenge("REAUTHENTICATE", "rollback-hmac"),
        new Date("2026-12-31T03:00:00Z"));
      input.event = { ...input.event, metadata: { inject_failure: "true" } } as never;
      await expect(store.addIdentifierGuarded(input)).rejects.toThrow(/audit failure injected/);

      const rows = await client.query(
        "select id from auth_identity_identifiers where value_normalised = 'rollback@example.test'");
      expect(rows.rows).toHaveLength(0);
      const challenge = await client.query(
        "select consumed_at from auth_otp_challenges where identifier_hmac = 'rollback-hmac'");
      expect(challenge.rows[0].consumed_at).toBeNull();
    } finally {
      await client.query(
        "drop trigger if exists auth_audit_inject_failure on auth_audit_events");
    }
  });

  it("refuses the add when a revocation commits while the add waits for the lock", async () => {
    // Review F1 at 4e40b6ea. The add locks the identity and session rows, so a
    // concurrent revoke either commits before the lock is granted (this case:
    // the add then sees a revoked session and writes nothing) or waits behind
    // it. Without the locks the add reads an active session, the revoke commits,
    // and the add still inserts - which is what this case fails on.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const sessionId = await seedSession(identityId);
    const proof = await seedChallenge("REAUTHENTICATE", "revoke-race-hmac");
    const revoker = new Client({ connectionString: url });
    await revoker.connect();
    try {
      await revoker.query("begin");
      await revoker.query(
        "update auth_sessions set revoked_at = now() where id = $1", [sessionId]);
      const pending = store.addIdentifierGuarded(addInput(identityId, sessionId,
        "revoke-race@example.test", proof, new Date("2026-12-31T03:00:00Z")));
      // Let the add reach the lock and block on the uncommitted revoke.
      await new Promise((resolve) => setTimeout(resolve, 150));
      await revoker.query("commit");
      const outcome = await pending;
      expect(outcome.outcome).toBe("session_dead");

      const rows = await client.query(
        "select id from auth_identity_identifiers where value_normalised = 'revoke-race@example.test'");
      expect(rows.rows).toHaveLength(0);
      const challenge = await client.query(
        "select consumed_at from auth_otp_challenges where identifier_hmac = 'revoke-race-hmac'");
      expect(challenge.rows[0].consumed_at).toBeNull();
      const audit = await client.query(
        "select count(*)::int as n from auth_audit_events where event_type = 'auth.identifier_added'");
      expect(audit.rows[0].n).toBe(0);
    } finally {
      await revoker.end();
    }
  });

  it("spends the proof on a replay, and lets a tombstoned value be added again", async () => {
    // Replay: the same identity adding the same value twice. The second call is
    // a duplicate, not an error, and it costs a proof - an unspent replay was
    // the enumeration oracle (review P1 at 2daffd5d).
    // Tombstone: the index is partial on tombstoned_until, so an erased value is
    // free for another identity. The tombstone is set directly because the
    // removal path has its own suite; what is under test here is the add.
    const store = createDrizzleAuthStore(db as never);
    const identityId = await seedIdentity(client);
    const sessionId = await seedSession(identityId);
    const now = new Date("2026-12-31T03:00:00Z");

    const first = await store.addIdentifierGuarded(addInput(identityId, sessionId,
      "replay@example.test", await seedChallenge("REAUTHENTICATE", "replay-1"), now));
    expect(first.outcome).toBe("added");
    const second = await store.addIdentifierGuarded(addInput(identityId, sessionId,
      "replay@example.test", await seedChallenge("REAUTHENTICATE", "replay-2"), now));
    expect(second.outcome).toBe("duplicate");
    const unspent = await client.query(
      "select count(*)::int as n from auth_otp_challenges where consumed_at is null");
    expect(unspent.rows[0].n).toBe(0);

    await client.query(
      `update auth_identity_identifiers set tombstoned_until = now()
       where value_normalised = 'replay@example.test'`);
    const other = await seedIdentity(client);
    const readded = await store.addIdentifierGuarded(addInput(other, await seedSession(other),
      "replay@example.test", await seedChallenge("REAUTHENTICATE", "replay-3"), now));
    expect(readded.outcome).toBe("added");
  });
});

// The test recomputes the chain with its own copy of the canonical form
// rather than importing the adapter's, so a field silently dropped from
// the adapter's canonical string shows up as a mismatch instead of
// agreeing with itself.
// How many backends are inside the store's revoke UPDATE and blocked,
// directly or through the lock queue, by this holder - right now. Three
// properties make the count mean something. The statement text identifies
// the revoke. `pg_blocking_pids` is walked transitively, because the
// second waiter on one row queues behind the first waiter rather than
// behind the holder, and naming only direct blockers would undercount.
// And the caller has already asserted the table holds only the target row
// and the holder holds its lock, so a backend that chains to the holder is
// blocked on this session and not on some other UPDATE in the database.
async function waitForRevokeLockWaiters(
  client: Client,
  holderPid: number,
  expected: number,
): Promise<boolean> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const { rows } = await client.query(
      `with recursive waiting as (
         select a.pid
           from pg_stat_activity a
          where a.datname = current_database()
            and a.pid <> $1
            and a.wait_event_type = 'Lock'
            and a.query ilike '%update auth_sessions%'
       ), chain(waiter, blocker) as (
         select w.pid, b from waiting w, unnest(pg_blocking_pids(w.pid)) as b
         union
         select c.waiter, b from chain c, unnest(pg_blocking_pids(c.blocker)) as b
       )
       select count(distinct c.waiter)::int as n from chain c where c.blocker = $1`,
      [holderPid],
    );
    if ((rows[0].n as number) >= expected) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return false;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

async function seedIdentity(client: Client): Promise<string> {
  // PKs are app-generated (L2), so the test supplies the id the way the
  // adapter does.
  const id = uuidv7();
  await client.query(
    "insert into auth_identities (id, status, security_version) values ($1, 'active', 1)",
    [id],
  );
  return id;
}
