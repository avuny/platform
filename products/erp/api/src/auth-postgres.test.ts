import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  createDrizzleAuthStore, createDrizzleOtpStore, createDrizzleSignUpStore, uuidv7,
} from "@avuny/erp-db";
import { hashPassword } from "@avuny/auth";
import { createMemoryDelivery } from "@avuny/auth/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createErpApiApp } from "./app.js";

// The persisted leg of #10/#11's end-to-end criterion, as far as it can be
// proven without a deployable entry: the real Hono app, the real services,
// the **drizzle** stores, and the real migrated schema in Postgres. Every
// call below goes through HTTP on the app; nothing reaches into a store to
// arrange state except the seed, which is the equivalent of a row that
// already exists in the database.
//
// It runs only when DATABASE_URL points at a migrated database - the
// Postgres job migrates the real schema and then runs this file, the same
// way it runs the auth race suite. Without a database it skips, so a
// checkout with no Postgres stays green.
//
// What it does NOT prove, and does not claim: that a deployed process
// starts and serves these routes. That is the entry leg (#162/PR #175);
// this file proves the handler and store path a deployed entry would use.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

const keys = {
  identifierHmacKey: "postgres-identifier-key",
  keyVersion: 1,
  accessTokenKey: "postgres-access-token-key",
  accessTokenKid: "k1",
} as const;

const otpKeys = {
  ...keys,
  otpSecret: "postgres-otp-secret",
  proofSecret: "postgres-proof-secret",
  proofKid: "p1",
} as const;

const password = "correct-horse-9";
const identifier = "persisted@example.com";

withDatabase("erp/api auth flows against the migrated schema", () => {
  let client: Client;
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;
  let app: ReturnType<typeof createErpApiApp>["app"];
  let sent: ReturnType<typeof createMemoryDelivery>["sent"];
  const clock = { at: new Date("2026-12-26T00:00:00Z") };
  const now = () => clock.at;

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
    clock.at = new Date("2026-12-26T00:00:00Z");
    const delivery = createMemoryDelivery();
    sent = delivery.sent;
    const built = createErpApiApp(
      {
        store: createDrizzleAuthStore(db as never),
        keys,
        now,
      },
      { allowAnyOrigin: true },
      {
        otpStore: createDrizzleOtpStore(db as never),
        signUpStore: createDrizzleSignUpStore(db as never),
        delivery: delivery.delivery,
        keys: otpKeys,
        now,
      },
    );
    app = built.app;

    // The one seed: an account that already exists, as the database would
    // hold it. Everything after this is HTTP.
    const identityId = uuidv7();
    await client.query(
      "insert into auth_identities (id, status, security_version) values ($1, 'active', 1)",
      [identityId],
    );
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at)
       values ($1, $2, 'email', $3, true, now())`,
      [uuidv7(), identityId, identifier],
    );
    await client.query(
      "insert into auth_password_credentials (identity_id, hash) values ($1, $2)",
      [identityId, await hashPassword(password)],
    );
  });

  const json = (body: unknown, headers: Record<string, string> = {}) => ({
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

  const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0] as string;

  it("signs in, serves /auth/me, rotates the cookie on refresh, and revokes on sign-out", async () => {
    const signIn = await app.request("/auth/sign-in", json({ identifier, password }));
    expect(signIn.status).toBe(200);
    const body = (await signIn.json()) as { accessToken: string; refreshToken?: string };
    expect(body.refreshToken).toBeUndefined();
    const cookie = cookieOf(signIn);
    expect(cookie).toContain("refresh_token=");

    const me = await app.request("/auth/me", {
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.status).toBe(200);

    const refresh = await app.request("/auth/refresh", {
      ...json({}),
      headers: {
        "content-type": "application/json",
        cookie,
        "x-requested-with": "XMLHttpRequest",
      },
    });
    expect(refresh.status).toBe(200);
    const rotated = cookieOf(refresh);
    expect(rotated).toContain("refresh_token=");
    expect(rotated).not.toBe(cookie);

    const rotatedBody = (await refresh.json()) as { accessToken: string };
    const signOut = await app.request("/auth/sign-out", {
      ...json({}),
      headers: { "content-type": "application/json", authorization: `Bearer ${rotatedBody.accessToken}` },
    });
    expect(signOut.status).toBe(200);

    const after = await app.request("/auth/me", {
      headers: { authorization: `Bearer ${rotatedBody.accessToken}` },
    });
    expect(after.status).toBe(401);
  });

  it("redeems a proof over HTTP, writes the auth.sign_up audit row, and the session works", async () => {
    // A fresh value: the seeded identifier is already taken, and sign-up
    // for a taken identifier is the duplicate path (401), not a bug.
    const fresh = "signup-persisted@example.com";
    const send = await app.request("/auth/send-otp", json({ identifier: fresh, purpose: "SIGN_UP" }));
    expect(send.status).toBe(202);
    const challenge = (await send.json()) as { challengeId: string };
    const code = sent.at(-1)?.code as string;
    expect(code).toEqual(expect.any(String));

    const verify = await app.request("/auth/verify-otp", json({
      challengeId: challenge.challengeId, code, purpose: "SIGN_UP",
    }));
    expect(verify.status).toBe(200);
    const { verificationToken } = (await verify.json()) as { verificationToken: string };

    const signUp = await app.request("/auth/sign-up", json({
      verificationToken, identifier: fresh, password: "another-horse-9",
    }));
    expect(signUp.status).toBe(201);
    const signedUp = (await signUp.json()) as { accessToken: string; sessionId: string };

    const me = await app.request("/auth/me", {
      headers: { authorization: `Bearer ${signedUp.accessToken}` },
    });
    expect(me.status).toBe(200);

    const audit = await client.query(
      "select outcome, subject_identity_id, session_id from auth_audit_events where event_type = 'auth.sign_up'",
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].outcome).toBe("success");
    expect(audit.rows[0].session_id).toBe(signedUp.sessionId);
  });

  it("answers an unknown identifier and a wrong password identically over HTTP", async () => {
    const wrong = await app.request("/auth/sign-in", json({ identifier, password: "wrong-horse-9" }));
    const unknown = await app.request("/auth/sign-in", json({
      identifier: "nobody@example.com", password: "wrong-horse-9",
    }));
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    const wrongBody = (await wrong.json()) as { error: string };
    const unknownBody = (await unknown.json()) as { error: string };
    expect(unknownBody.error).toBe(wrongBody.error);
  });

  it("refuses a reused proof, and leaves one identity for the identifier", async () => {
    const fresh = "reused-proof@example.com";
    const send = await app.request("/auth/send-otp", json({ identifier: fresh, purpose: "SIGN_UP" }));
    const challenge = (await send.json()) as { challengeId: string };
    const code = sent.at(-1)?.code as string;
    const verify = await app.request("/auth/verify-otp", json({
      challengeId: challenge.challengeId, code, purpose: "SIGN_UP",
    }));
    const { verificationToken } = (await verify.json()) as { verificationToken: string };

    const first = await app.request("/auth/sign-up", json({
      verificationToken, identifier: fresh, password: "another-horse-9",
    }));
    expect(first.status).toBe(201);

    // Same proof again: the challenge is consumed, so the second attempt
    // cannot create a second account even though the identifier now
    // exists twice in intent.
    const second = await app.request("/auth/sign-up", json({
      verificationToken, identifier: fresh, password: "another-horse-9",
    }));
    // Exact, not "some 4xx": a consumed proof answers VERIFICATION_TOKEN_INVALID
    // with 400, and a greater-than-400 assertion would pass on a 500 crash -
    // a false green in the very proof this file exists to provide.
    expect(second.status).toBe(400);
    const secondBody = (await second.json()) as { error: string };
    expect(secondBody.error).toBe("VERIFICATION_TOKEN_INVALID");

    const identities = await client.query(
      `select count(*)::int as n from auth_identities i
         join auth_identity_identifiers d on d.identity_id = i.id
        where d.value_normalised = $1 and d.tombstoned_until is null`,
      [fresh],
    );
    expect(identities.rows[0].n).toBe(1); // one account for the value, never a second
  });
});
