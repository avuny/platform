import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createDrizzleAuthStore, uuidv7 } from "./store.js";

// Timing-oracle proof for the S3 revoke path (#230 external review P2,
// routed as a cure by coordinator delta 210). Runs only when
// DATABASE_URL points at a migrated database, the way race.test.ts does:
// the CI Postgres job migrates the real schema and runs this file, and a
// checkout with no Postgres skips it.
//
// The question this file answers: can a caller tell "no such session"
// from "a session that belongs to somebody else" by how long the answer
// takes? Both must take the same work. The guarantee is asserted
// structurally - every statement the store executes, in order - because
// a statement-sequence comparison cannot pass by luck. A wall-clock
// comparison follows it as a coarse guard, with the tolerance stated in
// the test rather than tuned until it went green.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

type Sink = string[] | null;

withDatabase("revoke path timing oracle against Postgres", () => {
  let client: Client;
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;
  let sink: Sink = null;
  let originalQuery: unknown;

  const normalise = (text: unknown): string =>
    String(text).replace(/\s+/g, " ").trim().toLowerCase();

  beforeAll(async () => {
    // Statements are counted on the pg client prototype, not on the pool:
    // drizzle's node-postgres driver holds its own reference to the
    // client's query function, so wrapping `pool.query` and the object
    // returned by `pool.connect` caught nothing (Postgres run
    // 52060994262 failed on an empty statement log, which is what
    // surfaced it). The prototype wrap sees every statement any client in
    // this process issues, including the BEGIN/COMMIT around a
    // transaction.
    originalQuery = Client.prototype.query;
    (Client.prototype as unknown as { query: (...args: unknown[]) => unknown }).query =
      function countingQuery(this: unknown, ...args: unknown[]) {
        if (sink) sink.push(normalise(args[0]));
        return (originalQuery as (...a: unknown[]) => unknown).apply(this, args);
      };

    pool = new Pool({ connectionString: url });
    db = drizzle(pool);
    client = new Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    (Client.prototype as unknown as { query: unknown }).query = originalQuery;
    await client.end();
    await pool.end();
  });

  beforeEach(async () => {
    await client.query(`truncate table
      auth_audit_events, auth_throttle, auth_otp_challenges, auth_refresh_tokens,
      auth_sessions, auth_password_credentials, auth_identity_identifiers, auth_identities
      restart identity cascade`);
  });

  const seedIdentity = async (): Promise<string> => {
    const id = uuidv7();
    await client.query(
      "insert into auth_identities (id, status, security_version) values ($1, 'active', 1)",
      [id],
    );
    return id;
  };

  const seedSession = async (identityId: string, id: string): Promise<void> => {
    await client.query(
      `insert into auth_sessions (
         id, identity_id, platform, authenticated_at,
         idle_expires_at, absolute_expires_at, created_at
       ) values ($1, $2, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())`,
      [id, identityId],
    );
  };

  const revoke = (store: ReturnType<typeof createDrizzleAuthStore>, identityId: string, sessionId: string) =>
    store.revokeSessionAudited({
      identityId,
      sessionId,
      reason: "revoked_by_user",
      now: new Date(),
      event: {
        eventType: "auth.sign_out", outcome: "success",
        subjectIdentityId: identityId, sessionId,
        ipAddress: null, userAgent: null, requestId: null,
        metadata: { scope: "one" },
      },
    });

  it("issues the same statements, in the same order, for an unknown id and a foreign one", async () => {
    // #230 review P2: an unknown session id and a session that belongs to
    // another identity must not be distinguishable by the work done. The
    // assertion is the statement sequence, so a branch that adds, drops,
    // reorders or short-circuits a statement on either path fails here
    // deterministically.
    const store = createDrizzleAuthStore(db as never);
    const mine = await seedIdentity();
    const theirs = await seedIdentity();
    const foreignSession = uuidv7();
    await seedSession(theirs, foreignSession);
    const unknownSession = uuidv7();

    sink = [];
    const unknownOutcome = await revoke(store, mine, unknownSession);
    const unknownStatements = [...sink];
    sink = [];

    const foreignOutcome = await revoke(store, mine, foreignSession);
    const foreignStatements = [...sink];
    sink = null;

    expect(unknownOutcome).toBe("missing");
    expect(foreignOutcome).toBe("missing");
    // The guarantee: identical statements, identical order, identical
    // count. A branch that adds, drops, reorders or short-circuits one
    // statement on either path fails here.
    expect(foreignStatements).toEqual(unknownStatements);
    // And the shape is the one the store promises: one conditional
    // UPDATE on the sessions table, then one re-read, and no audit row
    // written for either refusal.
    const sessionStatements = unknownStatements.filter((s) => s.includes("auth_sessions"));
    expect(sessionStatements).toHaveLength(2);
    expect(sessionStatements[0]).toContain("update auth_sessions");
    expect(sessionStatements[1]).toContain("select identity_id, revoked_at from auth_sessions");
    expect(unknownStatements.some((s) => s.includes("insert into auth_audit_events"))).toBe(false);

    // And neither attempt left evidence behind: no revocation, no audit.
    const sessions = await client.query("select revoked_at from auth_sessions where id = $1", [foreignSession]);
    expect(sessions.rows[0].revoked_at).toBeNull();
    const audits = await client.query("select count(*)::int as n from auth_audit_events");
    expect(audits.rows[0].n).toBe(0);
  });

  it("keeps the wall-clock difference between the two answers inside the stated tolerance", async () => {
    // Coarse guard, not the guarantee: the structural case above is what
    // binds the implementation. This one would catch a gross asymmetry
    // (an extra round trip per call, a sleep, a network hop) and is
    // stated with its tolerance rather than tuned until it passed.
    // Tolerance: the medians must sit within 1.5 ms of each other, and
    // the slower median must be no more than double the faster one.
    const store = createDrizzleAuthStore(db as never);
    const mine = await seedIdentity();
    const theirs = await seedIdentity();
    const foreignSession = uuidv7();
    await seedSession(theirs, foreignSession);

    const samples = 120;
    const unknownTimes: number[] = [];
    const foreignTimes: number[] = [];
    const unknownIds = Array.from({ length: samples }, () => uuidv7());

    for (let i = 0; i < samples; i += 1) {
      const unknownId = unknownIds[i] as string;
      let started = performance.now();
      await revoke(store, mine, unknownId);
      unknownTimes.push(performance.now() - started);

      started = performance.now();
      await revoke(store, mine, foreignSession);
      foreignTimes.push(performance.now() - started);
    }

    const median = (values: number[]): number => {
      const sorted = [...values].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0
        ? ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2
        : (sorted[middle] as number);
    };
    const unknownMedian = median(unknownTimes);
    const foreignMedian = median(foreignTimes);
    const slower = Math.max(unknownMedian, foreignMedian);
    const faster = Math.min(unknownMedian, foreignMedian);

    expect(slower - faster).toBeLessThanOrEqual(1.5);
    expect(slower).toBeLessThanOrEqual(faster * 2);
  });
});
