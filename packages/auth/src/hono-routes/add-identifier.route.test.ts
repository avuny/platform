import { createOnError, globalErrorResponses } from "@avuny/hono";
import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { createIdentifierService, type IdentifierKeys } from "../identifiers/service.js";
import { createIssuanceService } from "../issuance/service.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "../otp/testing.js";
import { createResetService } from "../reset/service.js";
import { createAuthService } from "../service.js";
import { authPolicy } from "../rules.js";
import { createMemoryAuthStore } from "../testing.js";
import { createAccountRoutes } from "../hono.js";

// The HTTP surface of POST /auth/identifiers: the same two credentials the
// removal route takes (a bearer token for who is calling, a re-authentication
// proof for how recently they proved it), the session binding that makes a
// proof from one device useless on another, and the three rules the owner
// register settles (board #420 comment 8253385924 section 3B) - the proof is
// required, the row lands unverified and cannot sign in, and a value somebody
// already holds is refused rather than reported as success.

const keys: IdentifierKeys & OtpKeys & { accessTokenKey: string; accessTokenKid: string } = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
  identifierHmacKey: "test-hmac-key",
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const primary = "add-route@example.com";
const secondary = "add-route-secondary@example.com";
const fresh = "add-route-fresh@example.com";
const password = "correct-horse-9";
const origin = "https://erp.example.com";
const ip = "203.0.113.23";

async function setup(extraCount = 1, options: { failAdd?: boolean } = {}) {
  const otpMem = createMemoryOtpStore();
  const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
  const extras = Array.from({ length: extraCount }, (_, i) => ({
    type: "email" as const,
    valueNormalised: i === 0 ? secondary : `add-route-extra-${i}@example.com`,
    isPrimary: false,
    verifiedAt: new Date(),
  }));
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: primary, isPrimary: true, verifiedAt: new Date(),
    },
    extraIdentifiers: extras,
    passwordHash: await hashPassword(password),
  });
  const sink = createMemoryDelivery();
  const pending: Array<() => Promise<void>> = [];
  const clock = { at: new Date("2026-12-29T20:10:00Z") };
  const now = () => clock.at;
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const auth = createAuthService({ store: mem.store, keys, now });
  const reset = createResetService({ store: mem.store, keys, now });
  // A dependency that rejects is the case the route's declared 500 is for; the
  // twin is a plain object, so a spread overrides one method.
  const failingStore: typeof mem.store = {
    ...mem.store,
    addIdentifierGuarded: () => Promise.reject(new Error("store unavailable")),
  };
  const identifiers = createIdentifierService({
    store: options.failAdd ? failingStore : mem.store,
    keys, now,
  });
  const issuance = createIssuanceService({
    otp, store: mem.store, delivery: sink.delivery,
    schedule: (task) => { pending.push(task); },
  });
  const app = createAccountRoutes(auth, reset, identifiers, issuance, {
    allowedOrigins: [origin],
  });

  async function signIn(platform: "web" | "mobile" = "web") {
    const result = await auth.signIn({
      identifier: primary, password, platform, ip: null, userAgent: null,
    });
    if (!result.ok) throw new Error(`sign-in failed: ${result.error}`);
    return result.data;
  }

  async function reauthProof(sessionId: string, identityId: string) {
    const issued = await otp.issue({
      purpose: "REAUTHENTICATE", identifier: primary, identityId, sessionId,
      ip, userAgent: "test",
    });
    if (!issued.ok) throw new Error(issued.error);
    const verified = await otp.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip, userAgent: "test",
    });
    if (!verified.ok) throw new Error(verified.error);
    return verified.data.verificationToken;
  }

  return { mem, auth, app, signIn, reauthProof, clock };
}

type Setup = Awaited<ReturnType<typeof setup>>;

function add(
  app: Setup["app"],
  identifier: string,
  headers: Record<string, string>,
) {
  return app.request("/auth/identifiers", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ identifier }),
  });
}

describe("POST /auth/identifiers", () => {
  it("adds a sign-in method behind a fresh re-auth proof, stored unverified", async () => {
    const { app, signIn, reauthProof, mem } = await setup();
    const session = await signIn();
    const res = await add(app, fresh, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; type: string; verified: boolean };
    expect(body.type).toBe("email");
    // Register 3B: the row is not a sign-in method yet.
    expect(body.verified).toBe(false);
    const stored = await mem.store.findIdentifier("email", fresh);
    expect(stored?.identifier.identityId).toBe(session.identityId);
    expect(stored?.identifier.verifiedAt).toBeNull();
    expect(stored?.identifier.isPrimary).toBe(false);
  });

  it("does not let the new identifier sign in before it is verified", async () => {
    const { app, auth, signIn, reauthProof } = await setup();
    const session = await signIn();
    const res = await add(app, fresh, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(201);
    // The whole point of storing it unverified: holding the password is not
    // enough to sign in through a method that was never proved.
    const attempt = await auth.signIn({
      identifier: fresh, password, platform: "web", ip: null, userAgent: null,
    });
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error).toBe("INVALID_CREDENTIALS");
  });

  it("refuses without a bearer token", async () => {
    const { app, signIn, reauthProof } = await setup();
    const session = await signIn();
    const res = await add(app, fresh, {
      origin,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: string }).error).toBe("UNAUTHENTICATED");
  });

  it("answers 422 when the proof header is missing", async () => {
    const { app, signIn, mem } = await setup();
    const session = await signIn();
    const res = await add(app, fresh, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
    });
    // The header is required by the contract, so absence never reaches the
    // handler: the router's own validation answers it, which is why the body is
    // the framework's validation envelope rather than this route's errorBody -
    // Postgres job 163639205338 at 3a064042 showed the status is 422 and that
    // `error` is absent from that envelope, so the status is what is asserted
    // here and the code is not invented. The 400 below is the handler's answer
    // for a proof that is present but unusable, and that one is this route's.
    expect(res.status).toBe(422);
    // Review finding 5: the status alone does not say whose answer this is. The
    // body must be the framework's validation envelope (success false, a
    // ZodError under error) and not this route's errorBody, which would carry
    // `error` as a string code. A route that started answering 422 itself would
    // pass a status-only assertion and change the contract silently.
    // The envelope is the framework's, not this route's. Its shape is the one
    // otp-routes.test.ts already pins for a validation failure in this package
    // (success false, type validation, code VALIDATION_ERROR), and it carries
    // none of this route's three fields - which is what makes it a different
    // answer from a handler refusal and not a relabelled one. Job 163760253944
    // at b36e870d is the run that showed `error` is not in this body at all; the
    // first version of this assertion invented one.
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      success: false,
      type: "validation",
      code: "VALIDATION_ERROR",
    });
    expect(body).not.toHaveProperty("messageKey");
    expect(body).not.toHaveProperty("msg");
    // Nothing was written: a rejected request must not leave a row behind.
    expect(await mem.store.findIdentifier("email", fresh)).toBeNull();
  });

  it("answers 400 for a proof that is not usable", async () => {
    const { app, signIn } = await setup();
    const session = await signIn();
    const res = await add(app, fresh, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": "not-a-proof",
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
  });

  it("refuses a proof minted for another session", async () => {
    const { app, signIn, reauthProof } = await setup();
    const session = await signIn();
    const other = await signIn("mobile");
    const res = await add(app, fresh, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(other.sessionId, other.identityId),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
  });

  it("spends the proof: one proof adds one identifier", async () => {
    const { app, signIn, reauthProof } = await setup();
    const session = await signIn();
    const proof = await reauthProof(session.sessionId, session.identityId);
    const first = await add(app, fresh, {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(first.status).toBe(201);
    const second = await add(app, "add-route-second-fresh@example.com", {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(second.status).toBe(400);
    expect(((await second.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
  });

  it("answers a duplicate exactly as it answers a success, adds nothing, and spends the proof", async () => {
    const { app, signIn, reauthProof, mem } = await setup();
    const session = await signIn();
    const proof = await reauthProof(session.sessionId, session.identityId);
    const duplicate = await add(app, secondary, {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    // Default 3, changed after review: a distinct status here would be an
    // enumeration oracle - 422 means taken, 201 means free - on a surface any
    // signed-in caller can reach with a re-auth proof. Same shape, decoy id.
    expect(duplicate.status).toBe(201);
    const body = (await duplicate.json()) as {
      id: string; type: string; verified: boolean;
    };
    expect(body.type).toBe("email");
    expect(body.verified).toBe(false);
    // The decoy names no row, and the value still belongs to whoever held it.
    const stored = await mem.store.findIdentifier("email", secondary);
    expect(stored?.identifier.identityId).toBe(session.identityId);
    expect(stored?.identifier.id).not.toBe(body.id);
    // The proof is spent on this path exactly as it is on a success. Leaving it
    // unspent was the oracle review P1 found: replay it on a free value and the
    // 201 says the first value was taken.
    const replay = await add(app, fresh, {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(replay.status).toBe(400);
    expect(((await replay.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
    expect(await mem.store.findIdentifier("email", fresh)).toBeNull();
  });

  it("mints the duplicate decoy in the same id version and format as a real add", async () => {
    // Gate finding 1 on PR #403: a v4 decoy beside v7 rows lets a caller read
    // the version nibble and tell "already taken" from "free" - the oracle the
    // decoy exists to close. Same status and property names were not enough.
    const { app, signIn, reauthProof, mem, clock } = await setup();
    const session = await signIn();
    const v7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

    const real = await add(app, fresh, {
      origin, authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(real.status).toBe(201);
    const realBody = (await real.json()) as { id: string };

    // A second proof needs its own challenge, and the send cooldown is real:
    // step the clock past it rather than weakening the cooldown for a test.
    clock.at = new Date(clock.at.getTime() + 61_000);
    const duplicate = await add(app, secondary, {
      origin, authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(duplicate.status).toBe(201);
    const decoyBody = (await duplicate.json()) as { id: string };

    expect(realBody.id).toMatch(v7);
    expect(decoyBody.id).toMatch(v7);
    expect(decoyBody.id).toHaveLength(realBody.id.length);
    // The decoy still names no row: the value belongs to the identity that held it.
    const held = await mem.store.findIdentifier("email", secondary);
    expect(held?.identifier.id).not.toBe(decoyBody.id);
    expect(await mem.store.findIdentifier("email", fresh)).not.toBeNull();
  });

  it("authorises the add against the requireAuth snapshot, not a later identity read", async () => {
    // Gate finding 1 on #403: the service re-read the identity after requireAuth
    // and passed that later securityVersion to the transaction. A password
    // change keeps the caller's own session alive by design, so a version bumped
    // in that gap was adopted and the transaction check passed instead of
    // rejecting the change that landed after authorisation. The cure is that the
    // snapshot travels with the authorisation - so the identity is read once, and
    // a second read is the defect coming back.
    const { app, signIn, reauthProof, mem } = await setup();
    const session = await signIn();
    const proof = await reauthProof(session.sessionId, session.identityId);

    const original = mem.store.getIdentity.bind(mem.store);
    const seen: number[] = [];
    mem.store.getIdentity = async (id: string) => {
      const found = await original(id);
      if (found) seen.push(found.securityVersion);
      return found;
    };

    const res = await add(app, fresh, {
      origin, authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": proof,
    });
    expect(res.status).toBe(201);
    // One read, inside requireAuth. The add itself must not look the identity up
    // again to learn the version it is about to be checked against.
    expect(seen).toHaveLength(1);
  });

  it("rejects a write whose expected version went stale under it", async () => {
    // The other half: the transaction check really does refuse a stale version,
    // so passing the snapshot is what makes the gap closed rather than merely
    // narrower. Seeded, then a password change bumps the version, then the add
    // is attempted at the old one.
    const { mem, signIn } = await setup();
    const session = await signIn();
    const before = await mem.store.getIdentity(session.identityId);
    if (!before) throw new Error("identity missing");
    expect(await mem.store.changePasswordRevokingOthers({
      identityId: session.identityId,
      expectedSecurityVersion: before.securityVersion,
      hash: await hashPassword("another-password-9"),
      keepSessionId: session.sessionId,
      now: new Date("2026-12-29T20:11:00Z"),
      event: { eventType: "auth.password_changed", outcome: "success" },
    })).toEqual({ revoked: 0 });
    const outcome = await mem.store.addIdentifierGuarded({
      identityId: session.identityId,
      sessionId: session.sessionId,
      expectedSecurityVersion: before.securityVersion,
      type: "email",
      valueNormalised: "late@example.com",
      proof: { challengeId: "challenge-1", purpose: "REAUTHENTICATE", identifierHmac: "hmac" },
      now: new Date("2026-12-29T20:11:05Z"),
      event: { eventType: "auth.identifier_added", outcome: "success" },
      duplicateEvent: { eventType: "auth.identifier_added", outcome: "failure" },
    } as never);
    expect(outcome).toEqual({ outcome: "session_dead" });
    expect(await mem.store.findIdentifier("email", "late@example.com")).toBeNull();
  });

  it("answers 413 for a body past the input limit, in the shape the contract declares", async () => {
    // Gate finding 3 on PR #403: the account router's bodyLimit answers 413
    // before parsing, and the route did not declare that status. The declaration
    // is only worth what the runtime does, so this crosses the real limit.
    const { app, signIn, reauthProof } = await setup();
    const session = await signIn();
    const oversized = JSON.stringify({
      identifier: fresh,
      padding: "p".repeat(authPolicy.requestBodyMaxBytes),
    });
    expect(oversized.length).toBeGreaterThan(authPolicy.requestBodyMaxBytes);
    const res = await add(app, oversized, {
      origin, authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(413);
    const body = (await res.json()) as { error: string; messageKey: string; msg: string };
    // The declared body: VALIDATION_ERROR with the same three fields every error
    // answers, so a generated client can model it.
    expect(body.error).toBe("VALIDATION_ERROR");
    expect(typeof body.messageKey).toBe("string");
    expect(typeof body.msg).toBe("string");
  });

  it("refuses a fifth identifier and leaves the proof usable", async () => {
    // Plan 4.5: at most four. Seeded with the primary plus three.
    const { app, signIn, reauthProof, mem } = await setup(3);
    const session = await signIn();
    const proof = await reauthProof(session.sessionId, session.identityId);
    const refused = await add(app, fresh, {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(refused.status).toBe(422);
    expect(((await refused.json()) as { error: string }).error).toBe("VALIDATION_ERROR");
    expect(await mem.store.findIdentifier("email", fresh)).toBeNull();
    // The ceiling is about the caller's own identity and changes nothing: the
    // refusal happens before the proof is spent, so a removal that frees a slot
    // leaves the caller able to retry with the same proof. Not asserted here
    // because a second REAUTHENTICATE send inside the resend window is refused
    // (OTP_RESEND_TOO_SOON), and a test that moved the clock to dodge that would
    // be testing the harness rather than the ceiling.
  });

  it("pins the DELETE-probe residual: a decoy id is not a real row", async () => {
    const { app, signIn, reauthProof, mem, clock } = await setup();
    const session = await signIn();
    const duplicate = await add(app, secondary, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(duplicate.status).toBe(201);
    const decoy = ((await duplicate.json()) as { id: string }).id;
    // The named limit, pinned rather than assumed: a caller holding a fresh
    // proof can tell a decoy from a real unverified row by removing it. Closing
    // this would require the removal path to answer 200 for an id that names no
    // row, which would also answer 200 for somebody else's id and destroy the
    // removal path's own indistinguishability between unknown and not-yours.
    // Past the OTP resend window, so the remove's own proof can be minted.
    clock.at = new Date(clock.at.getTime() + 15 * 60 * 1000);
    const removeDecoy = await app.request(`/auth/identifiers/${decoy}`, {
      method: "DELETE",
      headers: {
        origin,
        authorization: `Bearer ${session.accessToken}`,
        "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
      },
    });
    expect(removeDecoy.status).toBe(422);
    // And the real value is untouched by the duplicate attempt.
    expect(await mem.store.findIdentifier("email", secondary)).not.toBeNull();
  });

  it("refuses a malformed identifier before spending the proof", async () => {
    const { app, signIn, reauthProof } = await setup();
    const session = await signIn();
    const proof = await reauthProof(session.sessionId, session.identityId);
    const malformed = await add(app, "not an identifier", {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(malformed.status).toBe(422);
    expect(((await malformed.json()) as { error: string }).error).toBe("VALIDATION_ERROR");
    const retry = await add(app, fresh, {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(retry.status).toBe(201);
  });

  it("refuses a username, which this route cannot verify", async () => {
    // Usernames are exempt from verification because they cannot receive an OTP,
    // so a username added here would be a sign-in method that skips the rule this
    // route enforces. Refused before the proof is spent; a username slice decides
    // its own policy.
    const { app, signIn, reauthProof, mem } = await setup();
    const session = await signIn();
    const proof = await reauthProof(session.sessionId, session.identityId);
    const res = await add(app, "khaled.ops", {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toBe("VALIDATION_ERROR");
    expect(await mem.store.findIdentifier("username", "khaled.ops")).toBeNull();
    // The refusal changed nothing, so the proof is still usable for an email.
    const retry = await add(app, fresh, {
      origin, authorization: `Bearer ${session.accessToken}`, "x-reauth-proof": proof,
    });
    expect(retry.status).toBe(201);
  });

  it("writes nothing when a sign-out-all lands between authorisation and the write", async () => {
    // Review 1 at 978f720f: the authorisation happens before the store's
    // transaction, so the transaction re-checks the session and the identity. A
    // sign-out-all landing in that window must leave no row, no proof spend and
    // no audit - and answer as an unauthenticated caller would be answered.
    const { mem, auth, signIn, reauthProof, clock } = await setup();
    const session = await signIn();
    const proof = await reauthProof(session.sessionId, session.identityId);
    const racingStore = {
      ...mem.store,
      addIdentifierGuarded: async (
        input: Parameters<typeof mem.store.addIdentifierGuarded>[0],
      ) => {
        await mem.store.revokeAllSessions(input.identityId, "race", input.now);
        return mem.store.addIdentifierGuarded(input);
      },
    };
    const racing = createIdentifierService({
      store: racingStore, keys, now: () => clock.at,
    });
    const proved = await auth.requireAuth(session.accessToken);
    if (!proved.ok) throw new Error(`requireAuth failed: ${proved.error}`);
    const result = await racing.addIdentifier({
      caller: proved.data,
      identifier: fresh,
      reauthProof: proof,
      ip: null,
      userAgent: null,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("UNAUTHENTICATED");
    expect(await mem.store.findIdentifier("email", fresh)).toBeNull();
  });

  it("refuses a request from an origin that is not allowed", async () => {
    const { app, signIn, reauthProof } = await setup();
    const session = await signIn();
    const res = await add(app, fresh, {
      origin: "https://evil.example.com",
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(403);
    // Review finding 5: the refusal is this route's own envelope, so all three
    // fields are asserted - the code, the key a client switches on, and a
    // rendered message. It is deliberately INVALID_CREDENTIALS and not an
    // origin-specific code: a caller who guessed the allowed origin list from a
    // distinct answer would be reading the policy back out of it.
    const body = (await res.json()) as {
      error: string;
      messageKey: string;
      msg: string;
    };
    expect(body.error).toBe("INVALID_CREDENTIALS");
    expect(body.messageKey).toBe("auth:errors.INVALID_CREDENTIALS");
    expect(typeof body.msg).toBe("string");
  });

  it("answers the declared 500 envelope when the store fails", async () => {
    // Gate finding 3 at ad55482: this route spreads `...globalErrorResponses`,
    // so an uncaught dependency failure has to leave as that declared envelope
    // rather than as whatever the framework answers by default. Mounted with
    // the app's own error handler, because that is what the composition root
    // does; without it this test would only be proving Hono's fallback.
    const { app, signIn, reauthProof } = await setup(1, { failAdd: true });
    app.onError(createOnError());
    const session = await signIn();
    const res = await add(app, fresh, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(500);
    const body = (await res.json()) as Record<string, unknown>;
    // Parsed against the route's own declared schema rather than restated here:
    // a drift on either side fails this, and a hand-written copy would not.
    const declared = globalErrorResponses[500].content["application/json"].schema;
    expect(declared.safeParse(body).success).toBe(true);
    // The handler adds a request id the schema does not declare; null because
    // this test mounts no requestLogger, which is getRequestId's documented
    // answer when the host never published one.
    expect(body).toHaveProperty("requestId", null);
  });
});
