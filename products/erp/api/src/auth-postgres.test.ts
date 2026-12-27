import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  createDrizzleAuthStore, createDrizzleOtpStore, createDrizzleSignUpStore, uuidv7,
} from "@avuny/erp-db";
import { hashPassword } from "@avuny/auth";
import { createMemoryDelivery } from "@avuny/auth/testing";
import type { OtpDelivery, OtpStore } from "@avuny/auth";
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

  // The app under test, over the migrated schema. A test that needs a
  // different delivery port or a way to await the post-response send builds
  // its own instance over the same database rather than mutating this one.
  const buildApp = (
    deliveryOverride?: OtpDelivery,
    schedule?: (task: () => Promise<void>) => void,
    otpStoreOverride?: OtpStore,
  ) => {
    const delivery = createMemoryDelivery();
    sent = delivery.sent;
    return createErpApiApp(
      {
        store: createDrizzleAuthStore(db as never),
        keys,
        now,
      },
      { allowAnyOrigin: true },
      {
        otpStore: otpStoreOverride ?? createDrizzleOtpStore(db as never),
        signUpStore: createDrizzleSignUpStore(db as never),
        delivery: deliveryOverride ?? delivery.delivery,
        ...(schedule ? { scheduleAfterResponse: schedule } : {}),
        keys: otpKeys,
        now,
      },
    ).app;
  };

  // Counted through the second connection, not through the app's pool: what
  // a restarted process would read is the database, and that is the point.
  const accountCount = async (value: string) => {
    const rows = await client.query(
      `select count(*)::int as n from auth_identities i
         join auth_identity_identifiers d on d.identity_id = i.id
        where d.value_normalised = $1 and d.tombstoned_until is null`,
      [value],
    );
    return rows.rows[0].n as number;
  };

  /** send-otp then verify-otp over HTTP, returning the proof for sign-up. */
  const proofFor = async (target: string) => {
    const send = await app.request("/auth/send-otp", json({ identifier: target, purpose: "SIGN_UP" }));
    expect(send.status).toBe(202);
    const { challengeId } = (await send.json()) as { challengeId: string };
    const code = sent.at(-1)?.code as string;
    expect(code).toEqual(expect.any(String));
    const verify = await app.request("/auth/verify-otp", json({ challengeId, code, purpose: "SIGN_UP" }));
    expect(verify.status).toBe(200);
    const { verificationToken } = (await verify.json()) as { verificationToken: string };
    return { challengeId, verificationToken };
  };

  beforeEach(async () => {
    await client.query(`truncate table
      auth_audit_events, auth_throttle, auth_otp_challenges, auth_refresh_tokens,
      auth_sessions, auth_password_credentials, auth_identity_identifiers, auth_identities
      restart identity cascade`);
    clock.at = new Date("2026-12-26T00:00:00Z");
    app = buildApp();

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

  // ---- #11's two unproven gaps, at the HTTP boundary -------------------
  //
  // Both are the same question the memory stores already answer: does the
  // guarantee hold when the state lives in Postgres and the requests arrive
  // together rather than in sequence? Each case below states the outcome it
  // requires and then reads the database directly, because a status code
  // alone cannot show that only one row moved.

  it("voids the challenge in the database when delivery fails, and records a failure not a send", async () => {
    const pending: Array<Promise<void>> = [];
    const failing: OtpDelivery = {
      send: async () => {
        throw new Error("smtp refused the message");
      },
    };
    const fresh = "failed-send@example.com";
    // The same database, a different delivery port, and a collector so the
    // post-response work is awaited instead of raced with.
    const failingApp = buildApp(failing, (task) => {
      pending.push(task());
    });

    const send = await failingApp.request(
      "/auth/send-otp",
      json({ identifier: fresh, purpose: "SIGN_UP" }),
    );
    expect(send.status).toBe(202);
    const { challengeId } = (await send.json()) as { challengeId: string };
    await Promise.all(pending);

    const row = await client.query(
      "select consumed_at, verified_at from auth_otp_challenges where id = $1",
      [challengeId],
    );
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].consumed_at).not.toBeNull();
    expect(row.rows[0].verified_at).toBeNull();

    // B5: the delivery that failed is recorded as a failure, and nothing
    // claims a send that did not happen.
    const audit = await client.query(
      "select outcome, metadata from auth_audit_events where event_type = 'otp.sent'",
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].outcome).toBe("failure");
    expect(audit.rows[0].metadata).toMatchObject({ reason: "delivery_failed" });

    // The void is what a client meets. A wrong code on a live challenge
    // answers OTP_INVALID; a voided one answers OTP_EXPIRED, so this asserts
    // the exact error and not merely the 400 the two share.
    const verify = await failingApp.request(
      "/auth/verify-otp",
      json({ challengeId, code: "000000", purpose: "SIGN_UP" }),
    );
    expect(verify.status).toBe(400);
    expect(((await verify.json()) as { error: string }).error).toBe("OTP_EXPIRED");
  });

  it("issues exactly one proof when two verify-otp requests race on one challenge", async () => {
    const fresh = "verify-race@example.com";
    const send = await app.request(
      "/auth/send-otp",
      json({ identifier: fresh, purpose: "SIGN_UP" }),
    );
    const { challengeId } = (await send.json()) as { challengeId: string };
    const code = sent.at(-1)?.code as string;

    const [first, second] = await Promise.all([
      app.request("/auth/verify-otp", json({ challengeId, code, purpose: "SIGN_UP" })),
      app.request("/auth/verify-otp", json({ challengeId, code, purpose: "SIGN_UP" })),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    const winner = first.status === 200 ? first : second;
    const loser = first.status === 400 ? first : second;
    expect(((await winner.json()) as { verificationToken: string }).verificationToken).toEqual(
      expect.any(String),
    );
    expect(((await loser.json()) as { error: string }).error).toBe("OTP_EXPIRED");

    // One verified transition, and the loser refused rather than issued a
    // second proof. The attempt counter is not pinned to one value, because
    // both timings are correct and which one happens is the scheduler's: a
    // loser that arrives after the winner's transition is refused at the
    // already-verified check before the attempt is counted (B1), and one that
    // arrives before it counts its attempt and then loses the conditional
    // transition. Run 51927614136 failed this assertion at 2 and showed 1,
    // which is the first timing.
    const row = await client.query(
      "select verified_at, consumed_at, attempts from auth_otp_challenges where id = $1",
      [challengeId],
    );
    expect(row.rows[0].verified_at).not.toBeNull();
    expect(row.rows[0].consumed_at).toBeNull();
    expect([1, 2]).toContain(Number(row.rows[0].attempts));
  });

  it("answers a concurrent second send with the cooldown at the route, one code delivered", async () => {
    // #207's cure made the cooldown atomic inside the store transaction. Its
    // body named the pre-cure 500 as inferred from the store-level 23505
    // rather than captured at the route, so this case captures the route's
    // answer: two sends that reach the cooldown decision together must
    // resolve the way a sequential second click does - one 202, one 429 - and
    // only the winner's code may reach the delivery port.
    //
    // Starting two requests in one tick does not by itself prove they overlap
    // (external review 8094186449): if the first commits before the second
    // runs its cooldown SELECT, the second sees the new row and answers
    // `too_soon` even with the advisory lock removed, and every assertion
    // below still passes. So the overlap is forced, not hoped for: the store
    // is wrapped in a barrier that holds each caller at the door of
    // `createChallenge` - the call that opens the cooldown transaction - until
    // both are there, then releases them together. `arrivals` is asserted, so
    // a run that fails to overlap fails the test instead of quietly measuring
    // the sequential path.
    //
    // The mutation that keeps this honest: delete the
    // `pg_advisory_xact_lock` statement in packages/auth/src/drizzle/store.ts
    // and this case must fail. Probe run 51955532889 (probe PR #214, closed
    // unmerged) did exactly that: step 10 failed [202, 500] against
    // [202, 429] with 23505 in the detail.
    const inner = createDrizzleOtpStore(db as never);
    const arrivals = { count: 0 };
    // How each caller left the barrier. "both" means the second arrival
    // opened it while this caller was still waiting; "timeout" means this
    // caller gave up first, so it was never held against a concurrent peer.
    const releases: Array<"both" | "timeout"> = [];
    let openBarrier = () => {};
    const bothInside = new Promise<void>((resolve) => {
      openBarrier = resolve;
    });
    const gatedStore: OtpStore = {
      ...inner,
      async createChallenge(input) {
        arrivals.count += 1;
        if (arrivals.count === 2) openBarrier();
        // Bounded, so a second request that never reaches the store fails the
        // case instead of hanging the suite - but the timeout is recorded as a
        // release mode and asserted below, because a timed-out first caller
        // was not overlapping anything.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const released = await Promise.race([
          bothInside.then(() => "both" as const),
          new Promise<"timeout">((resolve) => {
            timer = setTimeout(() => resolve("timeout"), 2_000);
          }),
        ]);
        if (timer) clearTimeout(timer);
        releases.push(released);
        return inner.createChallenge(input);
      },
    };

    const pending: Array<Promise<void>> = [];
    const collectingApp = buildApp(undefined, (task) => {
      pending.push(task());
    }, gatedStore);
    const request = json({ identifier: "send-race@example.com", purpose: "SIGN_UP" });
    const [first, second] = await Promise.all([
      collectingApp.request("/auth/send-otp", request),
      collectingApp.request("/auth/send-otp", request),
    ]);

    // Both requests were inside the store's cooldown path before either
    // proceeded into its transaction, and both were released by the second
    // arrival rather than by their own timeout. Without this the rest proves
    // nothing: a first caller that timed out had already committed before the
    // second arrived, and the second would then answer too_soon sequentially
    // even with the advisory lock removed.
    expect(arrivals.count).toBe(2);
    expect(releases).toEqual(["both", "both"]);

    expect([first.status, second.status].sort()).toEqual([202, 429]);
    const loser = first.status === 429 ? first : second;
    expect(((await loser.json()) as { error: string }).error).toBe("OTP_RESEND_TOO_SOON");

    // Exactly one delivery, and it belongs to the winner: a second code
    // would be dead on arrival because the loser's insert replaced the
    // winner's challenge.
    await Promise.all(pending);
    expect(sent).toHaveLength(1);

    // And one pending challenge in the database, not two.
    const pendingRows = await client.query(
      `select count(*)::int as n from auth_otp_challenges
        where verified_at is null and consumed_at is null`,
    );
    expect(pendingRows.rows[0].n).toBe(1);
  });

  it("answers a malformed session id the same way as a valid unknown one", async () => {
    // S3 external review 8106998266 P1: the session id is compared with a
    // uuid column, so a non-uuid reached Postgres, raised an invalid-UUID
    // error and answered 500 - a distinguishable answer that broke the
    // anti-probe contract the handler was built around. Against the real
    // schema it must be the same 401 an unknown valid uuid gets.
    const signIn = await app.request("/auth/sign-in", json({ identifier, password }));
    expect(signIn.status).toBe(200);
    const { accessToken } = (await signIn.json()) as { accessToken: string };
    const headers = { authorization: `Bearer ${accessToken}` };

    const malformed = await app.request("/auth/sessions/not-a-uuid", { method: "DELETE", headers });
    const unknown = await app.request(
      "/auth/sessions/00000000-0000-7000-8000-000000000000",
      { method: "DELETE", headers },
    );
    expect(malformed.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await malformed.json()).toEqual(await unknown.json());
  });

  it("keeps the caller's live session on the page when newer revoked rows fill the cap", async () => {
    // #230 review B4 against the real schema: 24 newer revoked rows filled
    // `created_at desc limit 20` and pushed the caller's own live session -
    // the one making the call - off the list, where it stayed valid and
    // unrevocable through the API.
    const signIn = await app.request("/auth/sign-in", json({ identifier, password }));
    expect(signIn.status).toBe(200);
    const { accessToken } = (await signIn.json()) as { accessToken: string };
    const headers = { authorization: `Bearer ${accessToken}` };

    const newest = await client.query(
      "select identity_id, id from auth_sessions order by created_at desc limit 1",
    );
    const identityId = newest.rows[0].identity_id as string;
    const currentSessionId = newest.rows[0].id as string;
    await client.query(
      `insert into auth_sessions (
         id, identity_id, platform, authenticated_at,
         idle_expires_at, absolute_expires_at, revoked_at, revoke_reason, created_at
       )
       select gen_random_uuid(), $1, 'web', now() + (g || ' seconds')::interval,
              now() + interval '1 hour', now() + interval '1 day',
              now() - interval '1 minute', 'revoked_by_user',
              now() + (g || ' seconds')::interval
       from generate_series(1, 24) g`,
      [identityId],
    );

    const listed = await app.request("/auth/sessions", { headers });
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as {
      sessions: Array<{ id: string; current: boolean; revokedAt: string | null }>;
      truncated: boolean;
    };
    expect(body.sessions).toHaveLength(20);
    expect(body.truncated).toBe(true);
    expect(body.sessions[0]?.id).toBe(currentSessionId);
    expect(body.sessions.filter((row) => row.current)).toHaveLength(1);
    // Live before dead: the only live row is the first one.
    expect(body.sessions.slice(1).every((row) => row.revokedAt !== null)).toBe(true);
  });

  it("refuses further verifies of a verified challenge without counting them", async () => {
    const fresh = "verified-refusal@example.com";
    const send = await app.request("/auth/send-otp", json({ identifier: fresh, purpose: "SIGN_UP" }));
    const { challengeId } = (await send.json()) as { challengeId: string };
    const code = sent.at(-1)?.code as string;
    const first = await app.request("/auth/verify-otp", json({ challengeId, code, purpose: "SIGN_UP" }));
    expect(first.status).toBe(200);

    // Six wrong codes after the challenge is already verified. With the B1
    // guard every one is refused at the already-verified check, before the
    // attempt is counted, so the answer stays OTP_EXPIRED and the row is
    // untouched. Without the guard the attempts accumulate (maxAttempts is
    // five) and the fifth wrong code consumes the challenge and answers
    // OTP_ATTEMPTS_EXCEEDED. That difference is the whole point: mutation
    // run 51937922248 at 5ae30f9 deleted the guard and this file still passed
    // eight of eight, so the earlier assertion could not tell them apart.
    for (let i = 0; i < 6; i += 1) {
      const again = await app.request(
        "/auth/verify-otp",
        json({ challengeId, code: "000000", purpose: "SIGN_UP" }),
      );
      expect(again.status).toBe(400);
      expect(((await again.json()) as { error: string }).error).toBe("OTP_EXPIRED");
    }

    const row = await client.query(
      "select attempts, consumed_at, verified_at from auth_otp_challenges where id = $1",
      [challengeId],
    );
    expect(Number(row.rows[0].attempts)).toBe(1);
    expect(row.rows[0].consumed_at).toBeNull();
    expect(row.rows[0].verified_at).not.toBeNull();

    // The correct code cannot mint a second proof either.
    const replay = await app.request("/auth/verify-otp", json({ challengeId, code, purpose: "SIGN_UP" }));
    expect(replay.status).toBe(400);
    expect(((await replay.json()) as { error: string }).error).toBe("OTP_EXPIRED");
  });

  it("creates one account when two sign-ups race on the same proof", async () => {
    const fresh = "signup-race-one-proof@example.com";
    const { verificationToken } = await proofFor(fresh);

    const [first, second] = await Promise.all([
      app.request("/auth/sign-up", json({ verificationToken, identifier: fresh, password: "another-horse-9" })),
      app.request("/auth/sign-up", json({ verificationToken, identifier: fresh, password: "another-horse-9" })),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 400]);
    const loser = first.status === 400 ? first : second;
    expect(((await loser.json()) as { error: string }).error).toBe("VERIFICATION_TOKEN_INVALID");
    expect(await accountCount(fresh)).toBe(1);
  });

  it("creates one account when two different proofs for one identifier race", async () => {
    const fresh = "signup-race-two-proofs@example.com";
    const first = await proofFor(fresh);
    // The resend cooldown is 60s and it is the service's own rule, so the
    // clock moves past it rather than the rule bending. The first challenge
    // is already verified, so the second send supersedes nothing.
    clock.at = new Date(clock.at.getTime() + 61_000);
    const second = await proofFor(fresh);
    expect(second.verificationToken).not.toBe(first.verificationToken);

    const [a, b] = await Promise.all([
      app.request("/auth/sign-up", json({ verificationToken: first.verificationToken, identifier: fresh, password: "another-horse-9" })),
      app.request("/auth/sign-up", json({ verificationToken: second.verificationToken, identifier: fresh, password: "another-horse-9" })),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 401]);
    const loser = a.status === 401 ? a : b;
    // Ruled behaviour for a taken identifier: the proof is spent and the
    // answer is the credentials one, indistinguishable from a bad sign-in.
    expect(((await loser.json()) as { error: string }).error).toBe("INVALID_CREDENTIALS");

    expect(await accountCount(fresh)).toBe(1);
    // The loser's account writes rolled back to the savepoint; only its proof
    // consume and its failure row stuck.
    const sessions = await client.query(
      `select count(*)::int as n from auth_sessions s
         join auth_identity_identifiers d on d.identity_id = s.identity_id
        where d.value_normalised = $1`,
      [fresh],
    );
    expect(sessions.rows[0].n).toBe(1);
    const audit = await client.query(
      "select outcome, metadata from auth_audit_events where event_type = 'auth.sign_up'",
    );
    expect(audit.rows.map((r) => r.outcome).sort()).toEqual(["failure", "success"]);
    expect(audit.rows.find((r) => r.outcome === "failure")?.metadata).toMatchObject({
      reason: "duplicate",
    });

    // Both proofs are spent, so neither can create an account on a retry.
    for (const token of [first.verificationToken, second.verificationToken]) {
      const retry = await app.request(
        "/auth/sign-up",
        json({ verificationToken: token, identifier: fresh, password: "another-horse-9" }),
      );
      expect(retry.status).toBe(400);
    }
  });
});
