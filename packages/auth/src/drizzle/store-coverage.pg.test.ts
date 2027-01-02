import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuditEventInput } from "../types.js";
import {
  createDrizzleAuthStore, createDrizzleOtpStore, createDrizzleSignUpStore, uuidv7,
} from "./store.js";

// Issue #417, the second half of the structural slice: coverage by execution.
//
// The static guard (`schema-insert-guard.test.ts`) has two rules. The first one -
// every insert supplies every NOT NULL column - moved to the database in
// `required-columns.pg.test.ts`, because `information_schema` already parsed the
// SQL and a spelling list cannot. This file moves the second rule: a store method
// that writes must have been *run* against the real schema, rather than matched
// by name against the text of some other test file.
//
// How it works, and why it is not another list:
//
// 1. The method names are parsed out of `store.ts` itself. A method added to the
//    store and not exercised here fails the map check, so the coverage set cannot
//    drift from the code it covers.
// 2. Every case runs inside one transaction that is always rolled back, so the
//    cases cannot see each other's rows and the database is left exactly as it
//    was found.
// 3. The `db` handed to the store is a recording proxy: every `execute` renders
//    its SQL through the dialect and the text is kept. A case that "runs" without
//    issuing a statement is a finding, which is how a method that silently no-ops
//    (a conditional update that matches nothing, an empty transaction) is caught
//    rather than counted.
// 4. Any database error fails the case. That is the class this exists for: the
//    add route once failed 23502 on the real schema while every in-memory test
//    passed, because the twin generated the id the real column has no default
//    for. Running the method against the migrated schema is what would have
//    caught it, without knowing which column was missing.
//
// What this file does not prove, named rather than implied: it does not prove
// concurrency (that is `race.test.ts`), it does not prove the route layer, and a
// method that writes only on a branch its case does not take is covered as "ran
// cleanly", not as "wrote". The case for each method is chosen to take the write
// branch; where a method's write needs a proof or a live session, the case seeds
// exactly that and asserts the outcome, so a silent refusal cannot pass as a
// success.

const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

const here = dirname(fileURLToPath(import.meta.url));
const storeSource = readFileSync(join(here, "store.ts"), "utf8");

// Every `async <name>(` the store defines, deduplicated: `writeAudit` is on both
// the auth and the OTP store, and one case covers both call sites.
const definedMethods = [
  ...new Set(
    [...storeSource.matchAll(/\basync\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)].map((match) => match[1] as string),
  ),
].sort();

type Database = Parameters<typeof createDrizzleAuthStore>[0];

const dialect = new PgDialect();
let recorded: string[] = [];

// A pass-through that records the SQL each statement would run. `execute` is what
// the store uses, `transaction` is how it groups writes, and both are wrapped so a
// statement issued through a transaction handle is recorded too.
const recording = (target: Database): Database =>
  new Proxy(target, {
    get(object, property) {
      const value = Reflect.get(object, property, object) as unknown;
      if (typeof value !== "function") return value as never;
      const callable = value as (...args: unknown[]) => unknown;
      if (property === "execute") {
        return (query: unknown) => {
          recorded.push(dialect.sqlToQuery(query as SQL).sql);
          return callable.call(object, query);
        };
      }
      if (property === "transaction") {
        return (callback: (tx: unknown) => unknown, ...rest: unknown[]) =>
          callable.call(object, (tx: unknown) => callback(recording(tx as Database)), ...rest);
      }
      return callable.bind(object);
    },
  }) as Database;

type Ctx = {
  tx: Database;
  auth: ReturnType<typeof createDrizzleAuthStore>;
  otp: ReturnType<typeof createDrizzleOtpStore>;
  signup: ReturnType<typeof createDrizzleSignUpStore>;
  /** Run the call under test. Every act must issue at least one statement. */
  act: <T>(call: () => Promise<T>) => Promise<T>;
};

type Case = (ctx: Ctx) => Promise<void>;

const auditEvent = (eventType: string): AuditEventInput => ({
  eventType,
  outcome: "success",
  keyVersion: 1,
  requestId: `req-${uuidv7()}`,
  metadata: {},
});

const later = (seconds: number): Date => new Date(Date.now() + seconds * 1000);

// The seed statements keep the column list on the `insert into` line and the values on
// the next one, because the static guard still on dev reads a single-line
// `insert into ... ${` as an insert built at runtime - its rule is a line shape rather
// than a parse. This file is what replaces that guard, so until the guard is deleted it
// has to be readable by it; a one-line insert with parameterised values is not actually
// built at runtime, and the guard cannot tell the difference.
const seedIdentity = async (
  tx: Database,
  options: { status?: string; securityVersion?: number } = {},
): Promise<string> => {
  const id = uuidv7();
  await tx.execute(sql`
    insert into auth_identities (id, status, security_version)
    values (${id}, ${options.status ?? "active"}::auth_identity_status, ${options.securityVersion ?? 1})`);
  return id;
};

const seedIdentifier = async (
  tx: Database,
  identityId: string,
  options: { type?: string; value?: string; primary?: boolean; verified?: boolean } = {},
): Promise<{ id: string; value: string }> => {
  const id = uuidv7();
  const value = options.value ?? `seed-${uuidv7()}@example.test`;
  await tx.execute(sql`
    insert into auth_identity_identifiers
      (id, identity_id, type, value_normalised, is_primary, verified_at)
    values (${id}, ${identityId}, ${options.type ?? "email"}::auth_identifier_type, ${value},
            ${options.primary ?? false}, ${options.verified ? new Date() : null})`);
  return { id, value };
};

const seedCredential = async (tx: Database, identityId: string, hash = "seeded-hash"): Promise<void> => {
  await tx.execute(sql`
    insert into auth_password_credentials (identity_id, hash)
    values (${identityId}, ${hash})`);
};

const seedSession = async (tx: Database, identityId: string): Promise<string> => {
  const id = uuidv7();
  await tx.execute(sql`
    insert into auth_sessions
      (id, identity_id, platform, authenticated_at, idle_expires_at, absolute_expires_at)
    values (${id}, ${identityId}, 'web', ${new Date()}, ${later(3_600)}, ${later(86_400)})`);
  return id;
};

const seedRefreshToken = async (
  tx: Database,
  sessionId: string,
  options: { tokenHash?: string; parentId?: string | null } = {},
): Promise<{ id: string; tokenHash: string }> => {
  const id = uuidv7();
  const tokenHash = options.tokenHash ?? `token-${uuidv7()}`;
  await tx.execute(sql`
    insert into auth_refresh_tokens (id, session_id, parent_id, token_hash)
    values (${id}, ${sessionId}, ${options.parentId ?? null}, ${tokenHash})`);
  return { id, tokenHash };
};

const seedThrottle = async (
  tx: Database,
  scope: string,
  keyHmac: string,
  windowStart: Date,
  count: number,
): Promise<void> => {
  await tx.execute(sql`
    insert into auth_throttle (id, scope, key_hmac, window_start, count)
    values (${uuidv7()}, ${scope}, ${keyHmac}, ${windowStart.toISOString()}, ${count})`);
};

const seedChallenge = async (
  tx: Database,
  options: {
    purpose?: string;
    identifierHmac?: string;
    identityId?: string | null;
    sessionId?: string | null;
    verified?: boolean;
    consumed?: boolean;
    maxAttempts?: number;
  } = {},
): Promise<{ id: string; identifierHmac: string }> => {
  const id = uuidv7();
  const identifierHmac = options.identifierHmac ?? `hmac-${uuidv7()}`;
  const now = new Date();
  await tx.execute(sql`
    insert into auth_otp_challenges
      (id, purpose, identifier_hmac, code_hmac, key_version, identity_id, session_id,
       attempts, max_attempts, expires_at, verified_at, consumed_at, created_at)
    values (${id}, ${options.purpose ?? "FORGET_PASSWORD"}, ${identifierHmac}, ${`code-${uuidv7()}`}, 1,
            ${options.identityId ?? null}, ${options.sessionId ?? null}, 0,
            ${options.maxAttempts ?? 5}, ${later(600)},
            ${options.verified ? now : null}, ${options.consumed ? now : null}, ${now})`);
  return { id, identifierHmac };
};

// One case per method the store defines. Each seeds the smallest state the write
// path needs, then acts exactly once so the recording belongs to the call under
// test and not to the fixture.
const cases: Record<string, Case> = {
  findIdentifier: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const { value } = await seedIdentifier(tx, identityId, { verified: true, primary: true });
    const found = await act(() => auth.findIdentifier("email", value));
    expect(found?.identifier.valueNormalised).toBe(value);
    expect(found?.identity.id).toBe(identityId);
  },

  getPasswordHash: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedCredential(tx, identityId, "hash-under-test");
    expect(await act(() => auth.getPasswordHash(identityId))).toBe("hash-under-test");
  },

  getIdentity: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    expect((await act(() => auth.getIdentity(identityId)))?.id).toBe(identityId);
  },

  reserveThrottle: async ({ auth, act }) => {
    expect(await act(() => auth.reserveThrottle("identifier", `reserve-${uuidv7()}`, new Date(), 5))).toBe(true);
  },

  releaseThrottle: async ({ tx, auth, act }) => {
    const keyHmac = `release-${uuidv7()}`;
    const windowStart = new Date();
    await seedThrottle(tx, "identifier", keyHmac, windowStart, 2);
    await act(() => auth.releaseThrottle("identifier", keyHmac, windowStart));
    // The postcondition, not just the statement. A release whose predicate matches
    // no row is still valid SQL and still issues a statement, so a recorder-only
    // assertion would pass it while the counter never moved (advisory 8311709467,
    // F5).
    const after = await tx.execute(sql`
      select count from auth_throttle
      where scope = 'identifier' and key_hmac = ${keyHmac}
        and window_start = ${windowStart.toISOString()}`);
    expect(
      Number((after.rows[0] as { count: string | number }).count),
      "the seeded count of 2 must be 1 after a release; a release that matched no row leaves it at 2",
    ).toBe(1);
  },

  clearThrottle: async ({ tx, auth, act }) => {
    const keyHmac = `clear-${uuidv7()}`;
    await seedThrottle(tx, "identifier", keyHmac, new Date(), 1);
    await act(() => auth.clearThrottle("identifier", keyHmac));
    // A delete that matches nothing removes nothing; the row must be gone.
    const after = await tx.execute(sql`
      select count(*)::int as remaining from auth_throttle
      where scope = 'identifier' and key_hmac = ${keyHmac}`);
    expect(
      (after.rows[0] as { remaining: number }).remaining,
      "the seeded row must be gone after a clear; a delete that matched no row leaves it",
    ).toBe(0);
  },

  createSession: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const created = await act(() =>
      auth.createSession({
        identityId,
        expectedSecurityVersion: 1,
        platform: "web",
        idleExpiresAt: later(3_600),
        absoluteExpiresAt: later(86_400),
        ip: "203.0.113.7",
        userAgent: "vitest",
        refreshTokenHash: `hash-${uuidv7()}`,
      }));
    expect(created?.session.identityId).toBe(identityId);
  },

  getSession: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    expect((await act(() => auth.getSession(sessionId)))?.id).toBe(sessionId);
  },

  listSessions: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const current = await seedSession(tx, identityId);
    await seedSession(tx, identityId);
    const listed = await act(() =>
      auth.listSessions({ identityId, currentSessionId: current, now: new Date(), limit: 10 }));
    expect(listed.sessions.length).toBe(2);
  },

  findRefreshToken: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    const { tokenHash } = await seedRefreshToken(tx, sessionId);
    expect((await act(() => auth.findRefreshToken(tokenHash)))?.tokenHash).toBe(tokenHash);
  },

  getRefreshToken: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    const { id } = await seedRefreshToken(tx, sessionId);
    expect((await act(() => auth.getRefreshToken(id)))?.id).toBe(id);
  },

  findRefreshTokenByParent: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    const parent = await seedRefreshToken(tx, sessionId);
    const child = await seedRefreshToken(tx, sessionId, { parentId: parent.id });
    expect((await act(() => auth.findRefreshTokenByParent(parent.id)))?.id).toBe(child.id);
  },

  rotateRefreshToken: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    const { id } = await seedRefreshToken(tx, sessionId);
    const rotated = await act(() =>
      auth.rotateRefreshToken({
        presentedId: id,
        newTokenHash: `rotated-${uuidv7()}`,
        now: new Date(),
        expect: "current",
        idleExpiresAt: later(3_600),
      }));
    expect(rotated?.parentId).toBe(id);
  },

  retireRefreshToken: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    const { id } = await seedRefreshToken(tx, sessionId);
    expect(await act(() => auth.retireRefreshToken(id, new Date()))).toBe(true);
  },

  revokeSession: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    await act(() => auth.revokeSession(sessionId, "signed_out", new Date()));
    expect((await auth.getSession(sessionId))?.revokedAt).not.toBeNull();
  },

  revokeAllSessions: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedSession(tx, identityId);
    await seedSession(tx, identityId);
    expect(await act(() => auth.revokeAllSessions(identityId, "signed_out_all", new Date()))).toBe(2);
  },

  revokeSessionAudited: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    const outcome = await act(() =>
      auth.revokeSessionAudited({
        identityId,
        sessionId,
        reason: "signed_out",
        now: new Date(),
        event: auditEvent("auth.sign_out"),
      }));
    expect(outcome).toBe("revoked");
  },

  revokeAllSessionsAudited: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedSession(tx, identityId);
    expect(await act(() =>
      auth.revokeAllSessionsAudited({
        identityId,
        reason: "signed_out_all",
        now: new Date(),
        event: auditEvent("auth.sign_out_all"),
      }))).toBe(1);
  },

  removeIdentifierGuarded: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedIdentifier(tx, identityId, { verified: true, primary: true });
    const target = await seedIdentifier(tx, identityId, { verified: true });
    const challenge = await seedChallenge(tx, { purpose: "FORGET_PASSWORD", identityId, verified: true });
    const outcome = await act(() =>
      auth.removeIdentifierGuarded({
        identityId,
        identifierId: target.id,
        event: auditEvent("auth.identifier_removed"),
        proof: {
          challengeId: challenge.id,
          purpose: "FORGET_PASSWORD",
          identifierHmac: challenge.identifierHmac,
        },
        now: new Date(),
      }));
    expect(outcome).toBe("removed");
  },

  addIdentifierGuarded: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedIdentifier(tx, identityId, { verified: true, primary: true });
    const sessionId = await seedSession(tx, identityId);
    const challenge = await seedChallenge(tx, { purpose: "ADD_IDENTIFIER", identityId, sessionId, verified: true });
    const added = await act(() =>
      auth.addIdentifierGuarded({
        identityId,
        sessionId,
        expectedSecurityVersion: 1,
        type: "email",
        valueNormalised: `added-${uuidv7()}@example.test`,
        event: auditEvent("auth.identifier_added"),
        duplicateEvent: auditEvent("auth.identifier_duplicate"),
        proof: {
          challengeId: challenge.id,
          purpose: "ADD_IDENTIFIER",
          identifierHmac: challenge.identifierHmac,
        },
        now: new Date(),
      }));
    expect(added.outcome).toBe("added");
  },

  changePasswordRevokingOthers: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedCredential(tx, identityId);
    const keepSessionId = await seedSession(tx, identityId);
    await seedSession(tx, identityId);
    const changed = await act(() =>
      auth.changePasswordRevokingOthers({
        identityId,
        expectedSecurityVersion: 1,
        hash: "changed-hash",
        keepSessionId,
        now: new Date(),
        event: auditEvent("auth.password_changed"),
      }));
    expect(changed).toEqual({ revoked: 1 });
  },

  resetPasswordRevokingAll: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedCredential(tx, identityId);
    await seedSession(tx, identityId);
    const challenge = await seedChallenge(tx, { purpose: "FORGET_PASSWORD", identityId, verified: true });
    const reset = await act(() =>
      auth.resetPasswordRevokingAll({
        identityId,
        expectedSecurityVersion: 1,
        hash: "reset-hash",
        now: new Date(),
        event: auditEvent("auth.password_reset"),
        proof: {
          challengeId: challenge.id,
          purpose: "FORGET_PASSWORD",
          identifierHmac: challenge.identifierHmac,
        },
      }));
    expect(reset).toEqual({ revoked: 1 });
  },

  setIdentityStatus: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    const updated = await act(() => auth.setIdentityStatus(identityId, "suspended", new Date()));
    expect(updated?.status).toBe("suspended");
  },

  touchLastSignIn: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await act(() => auth.touchLastSignIn(identityId, new Date()));
    expect((await auth.getIdentity(identityId))?.lastSignInAt).not.toBeNull();
  },

  touchLastActive: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await act(() => auth.touchLastActive(identityId, new Date()));
    expect((await auth.getIdentity(identityId))?.lastActiveAt).not.toBeNull();
  },

  updatePasswordHash: async ({ tx, auth, act }) => {
    const identityId = await seedIdentity(tx);
    await seedCredential(tx, identityId, "old-hash");
    expect(await act(() => auth.updatePasswordHash(identityId, "new-hash", 1))).toBe(true);
  },

  // `writeAudit` is on both stores and both write the chain row; one case, both
  // call sites, so neither can rot without this failing.
  writeAudit: async ({ tx, auth, otp, act }) => {
    await act(() => auth.writeAudit(auditEvent("auth.sign_in")));
    await act(() => otp.writeAudit(auditEvent("auth.otp_sent")));
    // Both call sites, both rows: an audit write that inserted nothing would still
    // issue its statement.
    const after = await tx.execute(sql`
      select event_type from auth_audit_events
      where event_type in ('auth.sign_in', 'auth.otp_sent')`);
    expect(after.rows.length, "both audit writes must leave a row").toBe(2);
  },

  reserveSend: async ({ otp, act }) => {
    expect(await act(() => otp.reserveSend("identifier", `send-${uuidv7()}`, new Date(), 5))).toBe(true);
  },

  releaseSend: async ({ tx, otp, act }) => {
    const keyHmac = `send-release-${uuidv7()}`;
    const windowStart = new Date();
    await seedThrottle(tx, "identifier", keyHmac, windowStart, 2);
    await act(() => otp.releaseSend("identifier", keyHmac, windowStart));
    const after = await tx.execute(sql`
      select count from auth_throttle
      where scope = 'identifier' and key_hmac = ${keyHmac}
        and window_start = ${windowStart.toISOString()}`);
    expect(
      Number((after.rows[0] as { count: string | number }).count),
      "the seeded count of 2 must be 1 after a send release; a release that matched no row leaves it at 2",
    ).toBe(1);
  },

  createChallenge: async ({ otp, act }) => {
    const created = await act(() =>
      otp.createChallenge({
        id: uuidv7(),
        purpose: "SIGN_UP",
        identifierHmac: `create-${uuidv7()}`,
        codeHmac: `code-${uuidv7()}`,
        keyVersion: 1,
        identityId: null,
        sessionId: null,
        maxAttempts: 5,
        expiresAt: later(600),
        now: new Date(),
        cooldownSeconds: 0,
      }));
    expect(created.kind).toBe("created");
  },

  findChallenge: async ({ tx, otp, act }) => {
    const challenge = await seedChallenge(tx, { purpose: "SIGN_UP" });
    expect((await act(() => otp.findChallenge(challenge.id)))?.id).toBe(challenge.id);
  },

  incrementAttempts: async ({ tx, otp, act }) => {
    const challenge = await seedChallenge(tx, { purpose: "SIGN_UP" });
    expect(await act(() => otp.incrementAttempts(challenge.id, new Date()))).toBe(1);
  },

  markVerified: async ({ tx, otp, act }) => {
    const challenge = await seedChallenge(tx, { purpose: "SIGN_UP" });
    expect(await act(() => otp.markVerified(challenge.id, new Date()))).toBe(true);
  },

  consumeChallenge: async ({ tx, otp, act }) => {
    const challenge = await seedChallenge(tx, { purpose: "SIGN_UP" });
    await act(() => otp.consumeChallenge(challenge.id, new Date()));
    expect((await otp.findChallenge(challenge.id))?.consumedAt).not.toBeNull();
  },

  consumeProof: async ({ tx, otp, act }) => {
    const identityId = await seedIdentity(tx);
    const sessionId = await seedSession(tx, identityId);
    const challenge = await seedChallenge(tx, {
      purpose: "REAUTHENTICATE", identityId, sessionId, verified: true,
    });
    expect(await act(() =>
      otp.consumeProof({
        id: challenge.id,
        purpose: "REAUTHENTICATE",
        identityId,
        sessionId,
        now: new Date(),
      }))).toBe(true);
  },

  redeemSignUp: async ({ tx, signup, act }) => {
    const identifierHmac = `signup-${uuidv7()}`;
    const challenge = await seedChallenge(tx, {
      purpose: "SIGN_UP", identifierHmac, verified: true,
    });
    const value = `signup-${uuidv7()}@example.test`;
    const redeemed = await act(() =>
      signup.redeemSignUp({
        proof: {
          challengeId: challenge.id,
          purpose: "SIGN_UP",
          identifierHmac: challenge.identifierHmac,
        },
        account: {
          identifierType: "email",
          identifierNormalised: value,
          passwordHash: "signup-hash",
          platform: "web",
          idleExpiresAt: later(3_600),
          absoluteExpiresAt: later(86_400),
          refreshTokenHash: `hash-${uuidv7()}`,
          ip: "203.0.113.9",
          userAgent: "vitest",
        },
        audit: { keyVersion: 1, requestId: `req-${uuidv7()}`, metadata: {} },
        now: new Date(),
      }));
    expect(redeemed.kind).toBe("created");
  },
};

describe("store method coverage", () => {
  it("every async method in store.ts has a case here, and every case a method", () => {
    // The map is derived from the source, so a method added to the store fails
    // this until its case exists. Both directions are asserted: a case named for
    // a method that no longer exists is stale coverage, which reads as proof.
    // The floor is pinned, not a minimum: an enumeration that shrinks passes an
    // "at least one" check, and a method set that quietly stops being parsed is
    // the same silent-skip failure this file exists to catch. 36 is the count at
    // this head; a change to it is a deliberate edit.
    expect(definedMethods.length, "the parsed method count is pinned; update the pin deliberately").toBe(36);
    // `name: async (...) => {}` is a valid property and invisible to the extractor
    // above, so it would add a method to the store without adding a case, and the
    // pinned count would not move. None exists at this head; this fails if one
    // appears rather than leaving the method uncovered (advisory 8311709467, F4).
    const propertyForm = [
      ...storeSource.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?:async\s*)?\(/gm),
    ].map((match) => match[1] as string);
    expect(
      propertyForm,
      "a store method written as a property is invisible to the extractor; write it as `async name(`",
    ).toEqual([]);
    expect(Object.keys(cases).sort()).toEqual(definedMethods);
  });
});

withDatabase("every store method runs against the migrated schema", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle> | undefined;

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
    db = drizzle(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  // One transaction per case, always rolled back: the cases cannot see each
  // other's rows, and a case that fails leaves nothing behind for the next file.
  const run = async (body: Case): Promise<{ statements: string[] }[]> => {
    if (!db) throw new Error("no database");
    const acts: { statements: string[] }[] = [];
    const rollback = Symbol("rollback");
    try {
      await db.transaction(async (tx) => {
        const recordedTx = recording(tx as unknown as Database);
        const ctx: Ctx = {
          tx: recordedTx,
          auth: createDrizzleAuthStore(recordedTx),
          otp: createDrizzleOtpStore(recordedTx),
          signup: createDrizzleSignUpStore(recordedTx),
          async act(call) {
            recorded = [];
            const result = await call();
            acts.push({ statements: [...recorded] });
            return result;
          },
        };
        await body(ctx);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    return acts;
  };

  for (const [name, body] of Object.entries(cases)) {
    it(`${name} runs, and issues a statement`, async () => {
      const acts = await run(body);
      // A case that made no call would otherwise pass on its seeds alone, and a
      // method that no-ops would pass on a call that issued nothing.
      expect(acts.length).toBeGreaterThan(0);
      for (const act of acts) expect(act.statements.length).toBeGreaterThan(0);
    });
  }
});
