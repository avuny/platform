import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { hashPassword } from "../crypto/password.js";
import { createAuthService } from "../service.js";
import { createDrizzleAuthStore, uuidv7 } from "./store.js";

// Issue #432, from the F1 finding on #402's gate (comment 8282987183).
//
// #402 refuses sign-in through an identifier that was never verified, and its
// regression tests prove that against the in-memory store. The gap the gate
// named: the same rule was never exercised against the persisted Drizzle
// adapter, so an adapter or null-mapping regression could let a persisted
// non-primary unverified row look verified to the service while every memory
// test still passed. The schema permits `verified_at` to be null on
// non-primary rows, so those rows are a shape production can actually hold.
//
// What this file proves: a real sign-in through the Postgres store, against a
// non-primary unverified email and a non-primary unverified phone, is refused
// with the same answer a wrong password gets, writes the `unverified_identifier`
// audit row to the database, and mints no session. The verified-email case is
// the control: it proves the fixture is otherwise signable, so the refusals are
// the rule and not an artefact of how the rows were seeded.
//
// What it does not prove, said plainly: nothing about the route layer, the
// proof flow or identifier add - those live in #403's own Postgres tests. This
// file is only the sign-in guard, at the adapter boundary.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

const keys = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
  identifierHmacKey: "test-hmac-key",
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const password = "correct-horse-9";
const verifiedEmail = "verified-pg@example.com";
// Synthetic values only. Never a real address or number, and never the
// owner's: the whole point of #402's cleanup was that real contact data has
// no place in this repository.
const unverifiedEmail = "unverified-pg@example.com";
const unverifiedPhone = "+15550100001";

withDatabase("unverified identifier sign-in against Postgres", () => {
  let client: Client;
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;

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

  // One identity holding a verified primary email plus two non-primary
  // unverified identifiers - the shape the schema allows and production can
  // hold. Seeded with SQL rather than through the store, because the store's
  // own write paths are what this test is meant to run against, not to
  // bootstrap from.
  const seedIdentity = async (): Promise<string> => {
    const identityId = uuidv7();
    await client.query(
      "insert into auth_identities (id, status, security_version) values ($1, 'active', 1)",
      [identityId],
    );
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at)
       values ($1, $2, 'email', $3, true, now())`,
      [uuidv7(), identityId, verifiedEmail],
    );
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at)
       values ($1, $2, 'email', $3, false, null)`,
      [uuidv7(), identityId, unverifiedEmail],
    );
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at)
       values ($1, $2, 'phone', $3, false, null)`,
      [uuidv7(), identityId, unverifiedPhone],
    );
    await client.query(
      "insert into auth_password_credentials (identity_id, hash) values ($1, $2)",
      [identityId, await hashPassword(password)],
    );
    return identityId;
  };

  const service = () => createAuthService({ store: createDrizzleAuthStore(db as never), keys });

  const refusalAudit = async (): Promise<
    { outcome: string; metadata: Record<string, unknown> }[]
  > => {
    const rows = await client.query(
      `select outcome, metadata from auth_audit_events
       where event_type = 'auth.sign_in' order by occurred_at`,
    );
    return rows.rows as { outcome: string; metadata: Record<string, unknown> }[];
  };

  const sessionCount = async (): Promise<number> => {
    const rows = await client.query("select count(*)::int as n from auth_sessions");
    return rows.rows[0].n as number;
  };

  it("refuses a persisted unverified email and records the reason", async () => {
    const identityId = await seedIdentity();
    const attempt = await service().signIn({
      identifier: unverifiedEmail, password, platform: "web", ip: null, userAgent: null,
    });

    // The assertion that fails if the guard is dropped: before the fix this
    // minted a session for an identifier nobody ever proved they owned.
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error).toBe("INVALID_CREDENTIALS");

    // The operator's half, read from the database rather than from a memory
    // array: the refusal is persisted, and persisted as this reason rather
    // than as a wrong password.
    const audit = await refusalAudit();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.outcome).toBe("failure");
    expect(audit[0]?.metadata?.reason).toBe("unverified_identifier");

    expect(await sessionCount()).toBe(0);
    const identifiers = await client.query(
      "select count(*)::int as n from auth_identity_identifiers where identity_id = $1",
      [identityId],
    );
    expect(identifiers.rows[0].n).toBe(3);
  });

  it("refuses a persisted unverified phone and records the reason", async () => {
    await seedIdentity();
    const attempt = await service().signIn({
      identifier: unverifiedPhone, password, platform: "web", ip: null, userAgent: null,
    });

    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error).toBe("INVALID_CREDENTIALS");

    const audit = await refusalAudit();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.metadata?.reason).toBe("unverified_identifier");
    expect(await sessionCount()).toBe(0);
  });

  it("still signs in through the verified identifier, so the refusals are the rule", async () => {
    await seedIdentity();
    const attempt = await service().signIn({
      identifier: verifiedEmail, password, platform: "web", ip: null, userAgent: null,
    });

    expect(attempt.ok).toBe(true);
    expect(await sessionCount()).toBe(1);
    const audit = await refusalAudit();
    // `every` is true on an empty array, so the old assertion would pass if the
    // success path stopped writing an audit row entirely. Exactly one row is what
    // this operation should write, and asserting that also rejects an unexpected
    // extra row that happened to end in a success - the shape the refusal cases
    // above already use.
    expect(audit).toHaveLength(1);
    expect(audit[0]?.outcome).toBe("success");
  });

  it("does not refuse a wrong password as unverified, so the two answers stay distinguishable", async () => {
    await seedIdentity();
    const attempt = await service().signIn({
      identifier: unverifiedEmail, password: "not-the-password", platform: "web", ip: null, userAgent: null,
    });

    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error).toBe("INVALID_CREDENTIALS");
    // Same public error, different internal reason: the password check runs
    // first, so the audit says wrong_password and not unverified_identifier.
    const audit = await refusalAudit();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.metadata?.reason).toBe("wrong_password");
    expect(await sessionCount()).toBe(0);
  });
});
