import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import { signAccessToken } from "../crypto/tokens.js";
import { createAuthRoutes } from "../hono.js";
import { createAuthService } from "../service.js";
import { createDrizzleAuthStore, uuidv7 } from "./store.js";

// Timing-oracle proof for the S3 revoke path (#230 external review P2,
// routed as a cure by coordinator delta 210). Runs only when
// DATABASE_URL points at a migrated database, the way race.test.ts does:
// the CI Postgres job migrates the real schema and runs this file, and a
// checkout with no Postgres skips it.
//
// The question this file answers: can a caller tell "no such session"
// from "a session that belongs to somebody else"? Two things are proven
// here and nothing more:
//
// 1. the store issues the same statements, in the same order, including
//    the transaction boundary, for both ids, compared after a
//    canonicalisation that leaves string literals untouched;
// 2. the API answers both with the same status, the same body bytes and
//    the same Fetch-visible headers (names lowercased and repeated fields
//    combined by the runtime, which is not the same claim as raw wire
//    bytes; `date` is the one field allowed to differ).
//
// What is NOT proven, and is not claimed: that the database does equal
// work. The foreign re-read returns a row where the unknown one returns
// none, and index work, row materialisation, lock waits and pool
// checkout are invisible to a statement log. Constant-time database work
// is not something this test, or any test in this repo, establishes.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

withDatabase("revoke path timing oracle against Postgres", () => {
  let client: Client;
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;

  // Canonicalisation for comparison only, and literal-safe: outside single
  // quotes the text is lowercased and whitespace-collapsed, inside a
  // quoted literal it is kept exactly, because case and spacing inside a
  // literal can change what the statement means (review 8112990518). A
  // change that only reformats the SQL compares equal; a change inside a
  // literal does not.
  const normalise = (text: unknown): string => {
    const source = String(text);
    let out = "";
    let inLiteral = false;
    let pendingSpace = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i] as string;
      if (inLiteral) {
        out += ch;
        if (ch === "'") {
          if (source[i + 1] === "'") {
            out += "'";
            i += 1;
          } else {
            inLiteral = false;
          }
        }
        continue;
      }
      if (ch === "'") {
        inLiteral = true;
        out += ch;
        pendingSpace = false;
        continue;
      }
      if (/\s/.test(ch)) {
        pendingSpace = out.length > 0;
        continue;
      }
      if (pendingSpace) {
        out += " ";
        pendingSpace = false;
      }
      out += ch.toLowerCase();
    }
    return out;
  };

  // Statements are recorded at the drizzle boundary, not at the pg client:
  // two attempts to wrap the client (pool.query, then Client.prototype.query)
  // caught nothing, because drizzle keeps its own reference to the driver's
  // query function. Wrapping the object the store is handed is the boundary
  // the store actually calls, and `PgDialect().sqlToQuery` turns the SQL
  // object into the text the database would receive. The transaction call
  // is recorded too, so a branch that opens one transaction where the other
  // opens none shows up in the sequence.
  const dialect = new PgDialect();
  const recordingDb = (log: string[]) => {
    const wrap = (target: { execute: unknown; transaction: unknown }) => ({
      execute: async (query: Parameters<PgDialect["sqlToQuery"]>[0], params?: unknown) => {
        log.push(normalise(dialect.sqlToQuery(query).sql));
        return (target.execute as (...a: unknown[]) => unknown).call(target, query, params);
      },
      transaction: async (fn: (tx: unknown) => unknown) => {
        log.push("begin transaction");
        const result = await (target.transaction as (f: (tx: unknown) => unknown) => unknown).call(
          target,
          (tx: unknown) => fn(wrap(tx as { execute: unknown; transaction: unknown })),
        );
        log.push("end transaction");
        return result;
      },
    });
    return wrap(db as unknown as { execute: unknown; transaction: unknown });
  };

  beforeAll(async () => {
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
    await client.query(`truncate table
      auth_audit_events, auth_throttle, auth_otp_challenges, auth_refresh_tokens,
      auth_sessions, auth_password_credentials, auth_identity_identifiers, auth_identities
      restart identity cascade`);
  });

  // Identity and session are seeded in one statement on purpose. The
  // package's Postgres files run in parallel and `race.test.ts` truncates
  // these same tables in its own beforeEach, so two separate inserts leave
  // a window where the identity can be truncated away before the session
  // lands. That window is what failed Postgres 52063856350 with a foreign
  // key violation on `auth_sessions`. One statement cannot be split by a
  // concurrent truncate, and `vitest.config.ts` now runs this package's
  // files serially so there is no concurrent truncate to begin with; this
  // seeding shape is belt and braces, and the row guard below is what makes
  // a truncate show up as a clear failure rather than a confusing one.
  const seedIdentityWithSession = async (): Promise<{ identityId: string; sessionId: string }> => {
    const identityId = uuidv7();
    const sessionId = uuidv7();
    await client.query(
      `with identity as (
         insert into auth_identities (id, status, security_version) values ($1, 'active', 1)
       ), session as (
         insert into auth_sessions (
           id, identity_id, platform, authenticated_at,
           idle_expires_at, absolute_expires_at, created_at
         ) values ($2, $1, 'web', now(), now() + interval '1 hour', now() + interval '1 day', now())
       )
       select 1`,
      [identityId, sessionId],
    );
    return { identityId, sessionId };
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
    // another identity must not be distinguishable by the work the store
    // does. The assertion is the statement sequence including the
    // transaction boundary, so a branch that adds, drops, reorders or
    // short-circuits a statement on either path fails here
    // deterministically.
    //
    // It does not assert equal database work: the foreign re-read returns
    // a row and the unknown one does not, and that difference is invisible
    // here. The externally observable answer is covered by the HTTP case
    // below.
    const mine = (await seedIdentityWithSession()).identityId;
    const foreignSession = (await seedIdentityWithSession()).sessionId;
    const unknownSession = uuidv7();

    const unknownStatements: string[] = [];
    const unknownOutcome = await revoke(
      createDrizzleAuthStore(recordingDb(unknownStatements) as never), mine, unknownSession,
    );
    const foreignStatements: string[] = [];
    const foreignOutcome = await revoke(
      createDrizzleAuthStore(recordingDb(foreignStatements) as never), mine, foreignSession,
    );

    expect(unknownOutcome).toBe("missing");
    expect(foreignOutcome).toBe("missing");
    expect(foreignStatements).toEqual(unknownStatements);
    // And the shape is the one the store promises: one transaction, one
    // conditional UPDATE on the sessions table, then one re-read, and no
    // audit row written for either refusal.
    expect(unknownStatements[0]).toBe("begin transaction");
    expect(unknownStatements.at(-1)).toBe("end transaction");
    const sessionStatements = unknownStatements.filter((s) => s.includes("auth_sessions"));
    expect(sessionStatements).toHaveLength(2);
    expect(sessionStatements[0]).toContain("update auth_sessions");
    expect(sessionStatements[1]).toContain("select identity_id, revoked_at from auth_sessions");
    expect(unknownStatements.some((s) => s.includes("insert into auth_audit_events"))).toBe(false);

    const sessions = await client.query("select revoked_at from auth_sessions where id = $1", [foreignSession]);
    expect(sessions.rows).toHaveLength(1);
    expect(sessions.rows[0].revoked_at).toBeNull();
    const audits = await client.query("select count(*)::int as n from auth_audit_events");
    expect(audits.rows[0].n).toBe(0);
  });

  it("answers a foreign session id and an unknown one identically over HTTP", async () => {
    // The observable half of the guarantee: whatever the database does
    // internally, the caller must not be able to tell the two apart from
    // the response. Status, body and every header except `date` are
    // compared, so a different error code, a different message, a
    // different content type or an extra header on either path fails here.
    const store = createDrizzleAuthStore(db as never);
    const service = createAuthService({ store, keys });
    const app = createAuthRoutes(service);

    const mineSeed = await seedIdentityWithSession();
    const mine = mineSeed.identityId;
    const mySession = mineSeed.sessionId;
    const foreignSession = (await seedIdentityWithSession()).sessionId;
    const unknownSession = uuidv7();

    const { accessToken } = signAccessToken(
      keys.accessTokenKey, keys.accessTokenKid, { sub: mine, sid: mySession }, 300,
    );
    const headers = { authorization: `Bearer ${accessToken}` };

    const foreign = await app.request(`/auth/sessions/${foreignSession}`, { method: "DELETE", headers });
    const unknown = await app.request(`/auth/sessions/${unknownSession}`, { method: "DELETE", headers });

    // The body is compared as bytes, not as decoded text: `Response.text()`
    // would let a difference in bytes that decode to the same string pass.
    // Headers are compared as the Fetch `Headers` iterator exposes them,
    // which is normalised - that is the layer a browser or client sees
    // through fetch, and it is the layer claimed here.
    const strip = (response: Response) =>
      Object.fromEntries([...response.headers].filter(([name]) => name !== "date"));
    const bodyBytes = async (response: Response) =>
      Array.from(new Uint8Array(await response.arrayBuffer()));

    expect(foreign.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await bodyBytes(foreign)).toEqual(await bodyBytes(unknown));
    expect(strip(foreign)).toEqual(strip(unknown));

    // And neither refusal touched the foreign session or the audit log.
    const sessions = await client.query("select revoked_at from auth_sessions where id = $1", [foreignSession]);
    expect(sessions.rows[0].revoked_at).toBeNull();
    const audits = await client.query("select count(*)::int as n from auth_audit_events");
    expect(audits.rows[0].n).toBe(0);
  });

  it("keeps the two answers in the same order of magnitude (flake guard)", async () => {
    // This is a flake guard, not a one-round-trip detector, and it says so
    // because a claim it cannot meet is worse than no case at all: at a
    // 1 ms baseline an extra 1 ms round trip is exactly 2x and exactly
    // 1.5 ms apart, so both bounds below would pass it. What it does catch
    // is a gross asymmetry - a sleep, a network hop, an extra transaction
    // - and a regression that makes one path an order of magnitude slower.
    const store = createDrizzleAuthStore(db as never);
    const mine = (await seedIdentityWithSession()).identityId;
    const foreignSession = (await seedIdentityWithSession()).sessionId;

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

    // Order of magnitude, not equality: 10x is the asymmetry this guards.
    expect(slower).toBeLessThanOrEqual(faster * 10);
  });
});
