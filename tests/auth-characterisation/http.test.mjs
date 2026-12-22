import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDriver, lit } from "./harness/driver.mjs";
import { CASES } from "./harness/cases.mjs";

/**
 * HTTP characterisation cases (S0): one test per catalogue case in
 * harness/cases.mjs, asserting measured books behaviour. Run only with a
 * configured target (see README.md rig). Without a target this file
 * registers one explicit not-run marker instead of passing silently.
 *
 * Isolation: auth tables reset once (driver.reset), then every case uses
 * its own identifier(s) and its own client IP (x-forwarded-for, read by
 * books outside production), so throttle/OTP buckets never leak between
 * cases. Time-dependent rules use driver.shiftTime (DB timestamps), not
 * sleeps. Rig must run books with OTP_RESEND_COOLDOWN=60s (the test-env
 * default is 1s; production default is 60s).
 */
const driver = createDriver();

if (!driver) {
  test("HTTP characterisation: NOT RUN (no target configured)", () => {
    assert.fail("Set AUTH_CHAR_TARGET=books AUTH_CHAR_BASE_URL=http://127.0.0.1:4100/api AUTH_CHAR_OUTBOX_FILE=... AUTH_CHAR_DATABASE_URL=... AUTH_CHAR_FAILED_SEND_BASE_URL=http://127.0.0.1:4101/api against the rig in README.md. Not a green S0.");
  });
} else {
  const runId = Date.now().toString(36);
  let ipCounter = 0;
  const nextIp = () => `10.${Math.floor(ipCounter / 250) + 1}.${(ipCounter++ % 250) + 1}.1`;
  const email = (tag) => `char-${runId}-${tag}@example.test`;
  const PASSWORD = "characterisation-password-1";
  const LONG_PASSWORD = "x".repeat(73); // > 72 bytes

  before(() => driver.reset());

  const sendSignUpOtp = (identifier, ip) =>
    driver.request("POST", "/auth/sign-up/send-otp", { body: { identifier }, ip });
  const verifyOtp = (challengeId, code, ip) =>
    driver.request("POST", "/otp/verify", { body: { challengeId, code }, ip });
  const signIn = (identifier, password, ip) =>
    driver.request("POST", "/auth/sign-in", { body: { identifier, password }, ip });

  /** Full public sign-up; returns seed result plus the proof/challenge used. */
  async function signUpUser(tag, { password = PASSWORD } = {}) {
    const identifier = email(tag);
    const ip = nextIp();
    const seeded = await driver.seed({ identifier, password, ip });
    return { ...seeded, ip };
  }

  /** Send + verify a sign-up OTP, returning the proof without signing up. */
  async function signUpProof(tag) {
    const identifier = email(tag);
    const ip = nextIp();
    const send = await sendSignUpOtp(identifier, ip);
    assert.equal(send.status, 202, send.text);
    const verify = await verifyOtp(send.json.data.challengeId, driver.lastOtp(identifier, "SIGN_UP"), ip);
    assert.equal(verify.status, 200, verify.text);
    return { identifier, ip, challengeId: send.json.data.challengeId, proof: verify.json.data.verificationToken };
  }

  const wrongCodeFor = (code) => (code === "000000" ? "000001" : "000000");

  // ── sign-up ──────────────────────────────────────────────────────────────

  test("signup-happy: OTP proof sign-up issues session, audit written", async () => {
    const identifier = email("happy");
    const ip = nextIp();
    const send = await sendSignUpOtp(identifier, ip);
    assert.equal(send.status, 202, send.text);
    assert.match(send.json.data.challengeId, /^[0-9a-f-]{36}$/);
    const ttlMs = Date.parse(send.json.data.expiresAt) - Date.now();
    assert.ok(ttlMs > 9 * 60_000 && ttlMs <= 10 * 60_000, `OTP TTL ~10m, got ${ttlMs}ms`);
    const cooldownMs = Date.parse(send.json.data.resendAvailableAt) - Date.now();
    assert.ok(cooldownMs > 50_000 && cooldownMs <= 60_000, `cooldown ~60s, got ${cooldownMs}ms`);

    const verify = await verifyOtp(send.json.data.challengeId, driver.lastOtp(identifier, "SIGN_UP"), ip);
    assert.equal(verify.status, 200, verify.text);
    const proofTtlMs = Date.parse(verify.json.data.expiresAt) - Date.now();
    assert.ok(proofTtlMs > 14 * 60_000 && proofTtlMs <= 15 * 60_000, `proof TTL ~15m, got ${proofTtlMs}ms`);

    const signUp = await driver.request("POST", "/auth/sign-up", {
      body: { identifier, name: "Char User", password: PASSWORD, verificationToken: verify.json.data.verificationToken },
      ip,
    });
    assert.equal(signUp.status, 201, signUp.text);
    assert.equal(signUp.json.data.user.identifier, identifier);
    assert.equal(signUp.json.data.user.identifierType, "email");
    assert.equal(signUp.json.data.user.platformRole, "user");
    assert.ok(signUp.json.data.tokens.accessToken);
    assert.ok(signUp.json.data.tokens.refreshToken, "mobile platform returns refresh token in body");
    const accessTtlMs = Date.parse(signUp.json.data.tokens.accessTokenExpiresAt) - Date.now();
    assert.ok(accessTtlMs > 14 * 60_000 && accessTtlMs <= 15 * 60_000, `access TTL ~15m, got ${accessTtlMs}ms`);

    const me = await driver.request("GET", "/users/me", { token: signUp.json.data.tokens.accessToken, ip });
    assert.equal(me.status, 200, me.text);
    assert.equal(me.json.data.id, signUp.json.data.user.id);

    const audit = driver.auditRows({ subjectUserId: signUp.json.data.user.id });
    assert.ok(audit.some((r) => r.event_type === "auth.sign_up" && r.outcome === "success"), JSON.stringify(audit));
  });

  test("signup-duplicate-identifier: suppressed delivery, duplicate maps to INVALID_CREDENTIALS", async () => {
    const existing = await signUpUser("dup-existing");
    // Re-send for a registered identifier: same 202 shape, no delivery.
    driver.shiftTime({ kind: "otp-created", seconds: 61, identifier: existing.identifier, purpose: "SIGN_UP" });
    const before = driver.otpDeliveries(existing.identifier, "SIGN_UP");
    const resend = await sendSignUpOtp(existing.identifier, existing.ip);
    assert.equal(resend.status, 202, resend.text);
    assert.equal(driver.otpDeliveries(existing.identifier, "SIGN_UP"), before, "delivery suppressed for registered identifier");

    // Duplicate create with a valid proof: seed the identifier row after
    // the proof is issued (the only way past suppression), then sign up.
    const { identifier, ip, proof } = await signUpProof("dup-create");
    const userId = driver.db(
      `INSERT INTO users (name, password_hash) VALUES ('Seeded', 'x') RETURNING id`,
    );
    driver.db(
      `INSERT INTO user_identifiers (user_id, type, value, is_primary, verified_at)
       VALUES (${lit(userId)}, 'email', ${lit(identifier)}, true, now())`,
    );
    const signUp = await driver.request("POST", "/auth/sign-up", {
      body: { identifier, name: "Char User", password: PASSWORD, verificationToken: proof }, ip,
    });
    // IDENTIFIER_ALREADY_EXISTS never surfaces: signUp maps createUser
    // failure to INVALID_CREDENTIALS (measured).
    assert.equal(signUp.status, 401, signUp.text);
    assert.equal(signUp.json.code, "INVALID_CREDENTIALS");
  });

  test("identifier-classification: HTTP is email-only, normalised lowercase (D-AUTH-06)", async () => {
    // Uppercase email is accepted and normalised.
    const upper = `Char-${runId}-Upper@Example.Test`;
    const ip = nextIp();
    const send = await sendSignUpOtp(upper, ip);
    assert.equal(send.status, 202, send.text);
    assert.equal(driver.otpDeliveries(upper.toLowerCase(), "SIGN_UP"), 1);
    const verify = await verifyOtp(send.json.data.challengeId, driver.lastOtp(upper, "SIGN_UP"), ip);
    const signUp = await driver.request("POST", "/auth/sign-up", {
      body: { identifier: upper, name: "Char User", password: PASSWORD, verificationToken: verify.json.data.verificationToken }, ip,
    });
    assert.equal(signUp.status, 201, signUp.text);
    assert.equal(signUp.json.data.user.identifier, upper.toLowerCase());

    // Phone and username classify internally in books, but the HTTP
    // identifier schema is email-only: 422 VALIDATION_ERROR everywhere.
    for (const identifier of ["+201012345678", "some-username", "not-an-email"]) {
      const res = await signIn(identifier, PASSWORD, nextIp());
      assert.equal(res.status, 422, `${identifier}: ${res.text}`);
      assert.equal(res.json.code, "VALIDATION_ERROR");
      const otp = await sendSignUpOtp(identifier, nextIp());
      assert.equal(otp.status, 422, `${identifier} send-otp: ${otp.text}`);
      assert.equal(otp.json.code, "VALIDATION_ERROR");
    }
  });

  test("weak-password: <8 is 422 validation, >72 bytes inconsistent per route (D-AUTH-05)", async () => {
    // Sign-up <8: zod validation, proof NOT consumed (still usable).
    const a = await signUpProof("weak-short");
    const short = await driver.request("POST", "/auth/sign-up", {
      body: { identifier: a.identifier, name: "Char User", password: "short", verificationToken: a.proof }, ip: a.ip,
    });
    assert.equal(short.status, 422, short.text);
    assert.equal(short.json.code, "VALIDATION_ERROR");
    const retry = await driver.request("POST", "/auth/sign-up", {
      body: { identifier: a.identifier, name: "Char User", password: PASSWORD, verificationToken: a.proof }, ip: a.ip,
    });
    assert.equal(retry.status, 201, `proof survived validation failure: ${retry.text}`);

    // Sign-up >72 bytes: proof consumed first, then 401 INVALID_CREDENTIALS
    // (createUser's WEAK_PASSWORD is remapped) and the proof is burnt.
    const b = await signUpProof("weak-long");
    const long = await driver.request("POST", "/auth/sign-up", {
      body: { identifier: b.identifier, name: "Char User", password: LONG_PASSWORD, verificationToken: b.proof }, ip: b.ip,
    });
    assert.equal(long.status, 401, long.text);
    assert.equal(long.json.code, "INVALID_CREDENTIALS");
    const reuse = await driver.request("POST", "/auth/sign-up", {
      body: { identifier: b.identifier, name: "Char User", password: PASSWORD, verificationToken: b.proof }, ip: b.ip,
    });
    assert.equal(reuse.status, 401, reuse.text);
    assert.equal(reuse.json.code, "INVALID_CREDENTIALS");

    // Change-password >72 bytes: 422 WEAK_PASSWORD (the snapshot status).
    const user = await signUpUser("weak-change");
    const change = await driver.request("PATCH", "/auth/password", {
      body: { currentPassword: PASSWORD, newPassword: LONG_PASSWORD },
      token: user.tokens.accessToken, ip: user.ip,
    });
    assert.equal(change.status, 422, change.text);
    assert.equal(change.json.code, "WEAK_PASSWORD");
  });

  // ── sign-in ──────────────────────────────────────────────────────────────

  test("signin-happy: correct credentials issue a new session", async () => {
    const user = await signUpUser("signin-happy");
    const res = await signIn(user.identifier, PASSWORD, user.ip);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.data.user.id, user.user.id);
    assert.ok(res.json.data.tokens.accessToken);
    assert.ok(res.json.data.tokens.refreshToken);
    assert.notEqual(res.json.data.tokens.refreshToken, user.tokens.refreshToken);
  });

  test("signin-wrong-password: 401 INVALID_CREDENTIALS, failure audited", async () => {
    const user = await signUpUser("signin-wrong");
    const res = await signIn(user.identifier, "wrong-password-1", user.ip);
    assert.equal(res.status, 401, res.text);
    assert.equal(res.json.code, "INVALID_CREDENTIALS");
    const failures = driver.auditRows({ subjectUserId: user.user.id, eventType: "auth.sign_in" })
      .filter((r) => r.outcome === "failure");
    assert.equal(failures.length, 1);
    assert.equal(failures[0].metadata.reason, "wrong_password");
    assert.ok(failures[0].identifier_hmac, "identifier stored as HMAC, not raw");
  });

  test("signin-unknown-identifier: indistinguishable from wrong password", async () => {
    const user = await signUpUser("signin-unknown");
    const wrong = await signIn(user.identifier, "wrong-password-1", nextIp());
    const unknown = await signIn(email("nobody"), PASSWORD, nextIp());
    assert.equal(unknown.status, wrong.status);
    assert.equal(unknown.json.code, wrong.json.code);
    assert.equal(unknown.json.message, wrong.json.message);
    assert.deepEqual(Object.keys(unknown.json).sort(), Object.keys(wrong.json).sort());
  });

  test("signin-throttle-identifier: 5 failures lock identifier, window expiry frees it (D-AUTH-04)", async () => {
    const user = await signUpUser("throttle-id");
    const ip = nextIp();
    for (let i = 0; i < 5; i++) {
      const res = await signIn(user.identifier, "wrong-password-1", ip);
      assert.equal(res.status, 401, `failure ${i + 1}: ${res.text}`);
    }
    const locked = await signIn(user.identifier, PASSWORD, ip);
    assert.equal(locked.status, 429, locked.text);
    assert.equal(locked.json.code, "TOO_MANY_ATTEMPTS");
    // Identifier bucket follows the identifier, not the IP.
    const lockedElsewhere = await signIn(user.identifier, PASSWORD, nextIp());
    assert.equal(lockedElsewhere.status, 429, lockedElsewhere.text);
    // Failures older than the 15m window no longer count.
    driver.shiftTime({ kind: "signin-failures", seconds: 16 * 60, ip });
    const freed = await signIn(user.identifier, PASSWORD, ip);
    assert.equal(freed.status, 200, freed.text);
  });

  test("signin-throttle-ip: 20 failures lock the IP, other IPs unaffected (D-AUTH-04)", async () => {
    const user = await signUpUser("throttle-ip");
    const ip = nextIp();
    for (let i = 0; i < 20; i++) {
      const res = await signIn(email(`throttle-ip-${i}`), PASSWORD, ip);
      assert.equal(res.status, 401, `failure ${i + 1}: ${res.text}`);
    }
    const locked = await signIn(user.identifier, PASSWORD, ip);
    assert.equal(locked.status, 429, locked.text);
    assert.equal(locked.json.code, "TOO_MANY_ATTEMPTS");
    const elsewhere = await signIn(user.identifier, PASSWORD, nextIp());
    assert.equal(elsewhere.status, 200, elsewhere.text);
  });

  // ── OTP ──────────────────────────────────────────────────────────────────

  test("otp-issue-verify: wrong code 400, correct code issues proof, code re-verifiable (D-AUTH-07)", async () => {
    const identifier = email("otp-verify");
    const ip = nextIp();
    const send = await sendSignUpOtp(identifier, ip);
    assert.equal(send.status, 202, send.text);
    const code = driver.lastOtp(identifier, "SIGN_UP");
    const wrong = await verifyOtp(send.json.data.challengeId, wrongCodeFor(code), ip);
    assert.equal(wrong.status, 400, wrong.text);
    assert.equal(wrong.json.code, "OTP_INVALID");
    const ok = await verifyOtp(send.json.data.challengeId, code, ip);
    assert.equal(ok.status, 200, ok.text);
    assert.ok(ok.json.data.verificationToken);
    // Measured: verifying the same challenge+code again succeeds and
    // issues another proof (same jti) until the proof is consumed.
    const again = await verifyOtp(send.json.data.challengeId, code, ip);
    assert.equal(again.status, 200, again.text);
    assert.ok(again.json.data.verificationToken);
    const unknownChallenge = await verifyOtp("00000000-0000-4000-8000-000000000000", code, ip);
    assert.equal(unknownChallenge.status, 400, unknownChallenge.text);
    assert.equal(unknownChallenge.json.code, "OTP_INVALID");
  });

  test("otp-attempt-cap: 5th wrong attempt exceeds, challenge then expired", async () => {
    const identifier = email("otp-cap");
    const ip = nextIp();
    const send = await sendSignUpOtp(identifier, ip);
    const code = driver.lastOtp(identifier, "SIGN_UP");
    for (let i = 1; i <= 4; i++) {
      const res = await verifyOtp(send.json.data.challengeId, wrongCodeFor(code), ip);
      assert.equal(res.status, 400, `attempt ${i}: ${res.text}`);
      assert.equal(res.json.code, "OTP_INVALID");
    }
    const fifth = await verifyOtp(send.json.data.challengeId, wrongCodeFor(code), ip);
    assert.equal(fifth.status, 429, fifth.text);
    assert.equal(fifth.json.code, "OTP_ATTEMPTS_EXCEEDED");
    const correct = await verifyOtp(send.json.data.challengeId, code, ip);
    assert.equal(correct.status, 400, correct.text);
    assert.equal(correct.json.code, "OTP_EXPIRED");
  });

  test("otp-expiry: expired challenge is OTP_EXPIRED", async () => {
    const identifier = email("otp-expiry");
    const ip = nextIp();
    const send = await sendSignUpOtp(identifier, ip);
    const code = driver.lastOtp(identifier, "SIGN_UP");
    driver.shiftTime({ kind: "otp-expires", seconds: 1, challengeId: send.json.data.challengeId });
    const res = await verifyOtp(send.json.data.challengeId, code, ip);
    assert.equal(res.status, 400, res.text);
    assert.equal(res.json.code, "OTP_EXPIRED");
  });

  test("otp-cooldown: resend inside 60s refused, after cooldown old challenge closed", async () => {
    const identifier = email("otp-cooldown");
    const ip = nextIp();
    const first = await sendSignUpOtp(identifier, ip);
    assert.equal(first.status, 202, first.text);
    const firstCode = driver.lastOtp(identifier, "SIGN_UP");
    const tooSoon = await sendSignUpOtp(identifier, ip);
    assert.equal(tooSoon.status, 429, tooSoon.text);
    assert.equal(tooSoon.json.code, "OTP_RESEND_TOO_SOON");
    driver.shiftTime({ kind: "otp-created", seconds: 61, identifier, purpose: "SIGN_UP" });
    const second = await sendSignUpOtp(identifier, ip);
    assert.equal(second.status, 202, second.text);
    assert.notEqual(second.json.data.challengeId, first.json.data.challengeId);
    const oldVerify = await verifyOtp(first.json.data.challengeId, firstCode, ip);
    assert.equal(oldVerify.status, 400, oldVerify.text);
    assert.equal(oldVerify.json.code, "OTP_EXPIRED", "superseded challenge reads as expired/consumed");
  });

  test("otp-hourly-limits: 5/hour per identifier, 20/hour per IP", async () => {
    const identifier = email("otp-hourly");
    const ip = nextIp();
    for (let i = 0; i < 5; i++) {
      const res = await sendSignUpOtp(identifier, ip);
      assert.equal(res.status, 202, `send ${i + 1}: ${res.text}`);
      driver.shiftTime({ kind: "otp-created", seconds: 61, identifier, purpose: "SIGN_UP" });
    }
    const sixth = await sendSignUpOtp(identifier, ip);
    assert.equal(sixth.status, 429, sixth.text);
    assert.equal(sixth.json.code, "OTP_RATE_LIMITED");

    const ipBucket = nextIp();
    for (let i = 0; i < 20; i++) {
      const res = await sendSignUpOtp(email(`otp-ip-${i}`), ipBucket);
      assert.equal(res.status, 202, `ip send ${i + 1}: ${res.text}`);
    }
    const twentyFirst = await sendSignUpOtp(email("otp-ip-21"), ipBucket);
    assert.equal(twentyFirst.status, 429, twentyFirst.text);
    assert.equal(twentyFirst.json.code, "OTP_RATE_LIMITED");
  });

  test("otp-anti-enumeration: known/unknown indistinguishable, delivery suppressed", async () => {
    const user = await signUpUser("otp-enum");
    const forgot = (identifier, ip) =>
      driver.request("POST", "/auth/forgot-password/send-otp", { body: { identifier }, ip });

    const known = await forgot(user.identifier, nextIp());
    assert.equal(known.status, 202, known.text);
    assert.equal(driver.otpDeliveries(user.identifier, "FORGET_PASSWORD"), 1);

    const unknownId = email("otp-enum-unknown");
    const unknown = await forgot(unknownId, nextIp());
    assert.equal(unknown.status, known.status);
    assert.deepEqual(Object.keys(unknown.json.data).sort(), Object.keys(known.json.data).sort());
    assert.equal(driver.otpDeliveries(unknownId, "FORGET_PASSWORD"), 0, "no delivery for unknown identifier");

    const requested = driver.auditRows({ eventType: "auth.password_reset_requested" });
    assert.ok(requested.some((r) => r.subject_user_id === user.user.id && r.metadata.suppressed === false));
    assert.ok(requested.some((r) => r.subject_user_id === null && r.metadata.suppressed === true));
  });

  test("otp-failed-send: 500, challenge stays live, otp.sent audited (D-AUTH-01)", async () => {
    assert.ok(
      driver.failedSendBaseUrl,
      "AUTH_CHAR_FAILED_SEND_BASE_URL required: second books instance whose capture outbox is unwritable (README rig)",
    );
    const identifier = email("otp-failed-send");
    const res = await driver.request("POST", "/auth/sign-up/send-otp", {
      body: { identifier }, ip: nextIp(), baseUrl: driver.failedSendBaseUrl,
    });
    // Measured: delivery failure is an unhandled 500 SERVER_ERROR, not
    // OTP_DELIVERY_FAILED 502; the challenge and otp.sent row persist.
    assert.equal(res.status, 500, res.text);
    assert.equal(res.json.code, "SERVER_ERROR");
    const live = driver.db(
      `SELECT count(*) FROM otps WHERE identifier = ${lit(identifier)} AND consumed_at IS NULL AND verified_at IS NULL`,
    );
    assert.equal(live, "1", "challenge stays live after failed send");
    const sent = driver.auditRows({ eventType: "otp.sent" })
      .filter((r) => r.metadata.purpose === "SIGN_UP" && r.metadata.suppressed === false);
    assert.ok(sent.length >= 1, "otp.sent success row written before delivery");
  });

  test("proof-single-use: consumed proof cannot sign up twice; wrong purpose refused", async () => {
    const { identifier, ip, proof } = await signUpProof("proof-single");
    const body = { identifier, name: "Char User", password: PASSWORD, verificationToken: proof };
    const first = await driver.request("POST", "/auth/sign-up", { body, ip });
    assert.equal(first.status, 201, first.text);
    const second = await driver.request("POST", "/auth/sign-up", { body, ip });
    assert.equal(second.status, 401, second.text);
    assert.equal(second.json.code, "INVALID_CREDENTIALS");

    // A SIGN_UP proof does not reset a password.
    const other = await signUpProof("proof-purpose");
    const reset = await driver.request("POST", "/auth/forgot-password/reset", {
      body: { verificationToken: other.proof, newPassword: "new-password-123" }, ip: other.ip,
    });
    assert.equal(reset.status, 400, reset.text);
    assert.equal(reset.json.code, "VERIFICATION_TOKEN_INVALID");
  });

  // ── sessions ─────────────────────────────────────────────────────────────

  test("refresh-rotate: refresh rotates token, session survives", async () => {
    const user = await signUpUser("refresh-rotate");
    const res = await driver.request("POST", "/auth/refresh", {
      body: { refreshToken: user.tokens.refreshToken }, ip: user.ip,
    });
    assert.equal(res.status, 200, res.text);
    assert.ok(res.json.data.tokens.accessToken);
    assert.ok(res.json.data.tokens.refreshToken);
    assert.notEqual(res.json.data.tokens.refreshToken, user.tokens.refreshToken);
    const me = await driver.request("GET", "/users/me", { token: res.json.data.tokens.accessToken, ip: user.ip });
    assert.equal(me.status, 200, me.text);
    const invalid = await driver.request("POST", "/auth/refresh", {
      body: { refreshToken: "not-a-real-token" }, ip: user.ip,
    });
    assert.equal(invalid.status, 401, invalid.text);
    assert.equal(invalid.json.code, "REFRESH_TOKEN_INVALID");
  });

  test("refresh-reuse: previous token reuse revokes session, audited (D-AUTH-04)", async () => {
    const user = await signUpUser("refresh-reuse");
    const rotated = await driver.request("POST", "/auth/refresh", {
      body: { refreshToken: user.tokens.refreshToken }, ip: user.ip,
    });
    assert.equal(rotated.status, 200, rotated.text);
    const reuse = await driver.request("POST", "/auth/refresh", {
      body: { refreshToken: user.tokens.refreshToken }, ip: user.ip,
    });
    assert.equal(reuse.status, 401, reuse.text);
    assert.equal(reuse.json.code, "REFRESH_TOKEN_REUSED");
    // Whole session revoked: even the current token is now dead.
    const current = await driver.request("POST", "/auth/refresh", {
      body: { refreshToken: rotated.json.data.tokens.refreshToken }, ip: user.ip,
    });
    assert.equal(current.status, 401, current.text);
    assert.equal(current.json.code, "REFRESH_TOKEN_INVALID");
    const me = await driver.request("GET", "/users/me", { token: rotated.json.data.tokens.accessToken, ip: user.ip });
    assert.equal(me.status, 401, me.text);
    const audit = driver.auditRows({ subjectUserId: user.user.id, eventType: "auth.refresh_reuse_detected" });
    assert.equal(audit.length, 1);
    assert.equal(audit[0].outcome, "failure");
  });

  test("sign-out: current session revoked, refresh and access dead", async () => {
    const user = await signUpUser("sign-out");
    const res = await driver.request("POST", "/auth/sign-out", { token: user.tokens.accessToken, ip: user.ip });
    assert.equal(res.status, 204, res.text);
    const me = await driver.request("GET", "/users/me", { token: user.tokens.accessToken, ip: user.ip });
    assert.equal(me.status, 401, me.text);
    assert.equal(me.json.code, "UNAUTHENTICATED");
    const refresh = await driver.request("POST", "/auth/refresh", {
      body: { refreshToken: user.tokens.refreshToken }, ip: user.ip,
    });
    assert.equal(refresh.status, 401, refresh.text);
    assert.equal(refresh.json.code, "REFRESH_TOKEN_INVALID");
  });

  test("sign-out-all: every session revoked", async () => {
    const user = await signUpUser("sign-out-all");
    const second = await signIn(user.identifier, PASSWORD, user.ip);
    assert.equal(second.status, 200, second.text);
    const res = await driver.request("POST", "/auth/sign-out-all", { token: user.tokens.accessToken, ip: user.ip });
    assert.equal(res.status, 204, res.text);
    for (const token of [user.tokens.accessToken, second.json.data.tokens.accessToken]) {
      const me = await driver.request("GET", "/users/me", { token, ip: user.ip });
      assert.equal(me.status, 401, me.text);
    }
    const audit = driver.auditRows({ subjectUserId: user.user.id, eventType: "auth.sign_out" });
    assert.ok(audit.some((r) => r.metadata.allDevices === true));
  });

  test("session-list-revoke: list marks current, revoke by id, unknown id 404", async () => {
    const user = await signUpUser("sessions");
    const second = await signIn(user.identifier, PASSWORD, user.ip);
    const list = await driver.request("GET", "/auth/sessions", { token: second.json.data.tokens.accessToken, ip: user.ip });
    assert.equal(list.status, 200, list.text);
    assert.equal(list.json.data.length, 2);
    assert.equal(list.json.data.filter((s) => s.current).length, 1);
    const other = list.json.data.find((s) => !s.current);

    const revoke = await driver.request("DELETE", `/auth/sessions/${other.id}`, {
      token: second.json.data.tokens.accessToken, ip: user.ip,
    });
    assert.equal(revoke.status, 204, revoke.text);
    const meOther = await driver.request("GET", "/users/me", { token: user.tokens.accessToken, ip: user.ip });
    assert.equal(meOther.status, 401, meOther.text);

    const unknown = await driver.request("DELETE", "/auth/sessions/00000000-0000-4000-8000-000000000000", {
      token: second.json.data.tokens.accessToken, ip: user.ip,
    });
    assert.equal(unknown.status, 404, unknown.text);
    assert.equal(unknown.json.code, "SESSION_NOT_FOUND");
    const audit = driver.auditRows({ subjectUserId: user.user.id, eventType: "session.revoked" });
    assert.equal(audit.length, 1);
  });

  // ── password ─────────────────────────────────────────────────────────────

  test("password-change: wrong current 403, success revokes other sessions", async () => {
    const user = await signUpUser("pw-change");
    const second = await signIn(user.identifier, PASSWORD, user.ip);
    const wrong = await driver.request("PATCH", "/auth/password", {
      body: { currentPassword: "wrong-password-1", newPassword: "new-password-123" },
      token: user.tokens.accessToken, ip: user.ip,
    });
    assert.equal(wrong.status, 403, wrong.text);
    assert.equal(wrong.json.code, "INVALID_CURRENT_PASSWORD");

    const ok = await driver.request("PATCH", "/auth/password", {
      body: { currentPassword: PASSWORD, newPassword: "new-password-123" },
      token: user.tokens.accessToken, ip: user.ip,
    });
    assert.equal(ok.status, 204, ok.text);
    const meCurrent = await driver.request("GET", "/users/me", { token: user.tokens.accessToken, ip: user.ip });
    assert.equal(meCurrent.status, 200, "current session survives password change");
    const meOther = await driver.request("GET", "/users/me", { token: second.json.data.tokens.accessToken, ip: user.ip });
    assert.equal(meOther.status, 401, "other sessions revoked");
    const oldSignIn = await signIn(user.identifier, PASSWORD, nextIp());
    assert.equal(oldSignIn.status, 401, oldSignIn.text);
    const newSignIn = await signIn(user.identifier, "new-password-123", nextIp());
    assert.equal(newSignIn.status, 200, newSignIn.text);
  });

  test("password-reset: OTP proof resets, all sessions revoked, weak refused first", async () => {
    const user = await signUpUser("pw-reset");
    const send = await driver.request("POST", "/auth/forgot-password/send-otp", {
      body: { identifier: user.identifier }, ip: user.ip,
    });
    assert.equal(send.status, 202, send.text);
    const verify = await verifyOtp(
      send.json.data.challengeId, driver.lastOtp(user.identifier, "FORGET_PASSWORD"), user.ip,
    );
    assert.equal(verify.status, 200, verify.text);
    const proof = verify.json.data.verificationToken;

    // Weak (>72) reset: 422 WEAK_PASSWORD and the proof is NOT consumed.
    const weak = await driver.request("POST", "/auth/forgot-password/reset", {
      body: { verificationToken: proof, newPassword: LONG_PASSWORD }, ip: user.ip,
    });
    assert.equal(weak.status, 422, weak.text);
    assert.equal(weak.json.code, "WEAK_PASSWORD");

    const reset = await driver.request("POST", "/auth/forgot-password/reset", {
      body: { verificationToken: proof, newPassword: "reset-password-123" }, ip: user.ip,
    });
    assert.equal(reset.status, 204, reset.text);
    const me = await driver.request("GET", "/users/me", { token: user.tokens.accessToken, ip: user.ip });
    assert.equal(me.status, 401, "reset revokes all sessions");
    const oldSignIn = await signIn(user.identifier, PASSWORD, nextIp());
    assert.equal(oldSignIn.status, 401, oldSignIn.text);
    const newSignIn = await signIn(user.identifier, "reset-password-123", nextIp());
    assert.equal(newSignIn.status, 200, newSignIn.text);
    // Security notice delivered to the primary identifier.
    const notices = driver.db(
      `SELECT count(*) FROM audit_events WHERE event_type = 'auth.password_reset_completed' AND subject_user_id = ${lit(user.user.id)}`,
    );
    assert.equal(notices, "1");
  });

  // ── accounts ─────────────────────────────────────────────────────────────

  test("suspended-account: 403 only after correct password, access dead, refresh still rotates (D-AUTH-08)", async () => {
    const user = await signUpUser("suspended");
    // Admin suspension state, seeded directly (admin routes need an admin
    // session; the state they write is exactly these three columns).
    driver.db(
      `UPDATE users SET status = 'suspended', suspended_at = now(), suspended_reason = 'char test'
       WHERE id = ${lit(user.user.id)}`,
    );
    const wrong = await signIn(user.identifier, "wrong-password-1", nextIp());
    assert.equal(wrong.status, 401, wrong.text);
    assert.equal(wrong.json.code, "INVALID_CREDENTIALS", "suspension not leaked on wrong password");
    const correct = await signIn(user.identifier, PASSWORD, nextIp());
    assert.equal(correct.status, 403, correct.text);
    assert.equal(correct.json.code, "ACCOUNT_SUSPENDED");
    const me = await driver.request("GET", "/users/me", { token: user.tokens.accessToken, ip: user.ip });
    assert.equal(me.status, 401, me.text);
    // Measured: suspension does not revoke sessions and refresh rotation
    // does not check user status, so a suspended user's refresh token
    // still rotates (the new access token is then rejected by requireAuth).
    const refresh = await driver.request("POST", "/auth/refresh", {
      body: { refreshToken: user.tokens.refreshToken }, ip: user.ip,
    });
    assert.equal(refresh.status, 200, refresh.text);
    const meRefreshed = await driver.request("GET", "/users/me", {
      token: refresh.json.data.tokens.accessToken, ip: user.ip,
    });
    assert.equal(meRefreshed.status, 401, meRefreshed.text);
  });

  // ── errors / audit ───────────────────────────────────────────────────────

  test("error-codes-statuses: measured code/status pairs match snapshot", async () => {
    const user = await signUpUser("errors");
    const ip = nextIp();
    const measured = {};
    const record = (res) => { measured[res.json.code] = res.status; };

    record(await signIn(user.identifier, "wrong-password-1", ip)); // INVALID_CREDENTIALS
    record(await driver.request("POST", "/auth/refresh", { body: { refreshToken: "nope" }, ip })); // REFRESH_TOKEN_INVALID
    record(await driver.request("DELETE", "/auth/sessions/00000000-0000-4000-8000-000000000000", { token: user.tokens.accessToken, ip })); // SESSION_NOT_FOUND
    record(await driver.request("PATCH", "/auth/password", {
      body: { currentPassword: "wrong-password-1", newPassword: "new-password-123" }, token: user.tokens.accessToken, ip,
    })); // INVALID_CURRENT_PASSWORD
    record(await driver.request("PATCH", "/auth/password", {
      body: { currentPassword: PASSWORD, newPassword: LONG_PASSWORD }, token: user.tokens.accessToken, ip,
    })); // WEAK_PASSWORD
    record(await verifyOtp("00000000-0000-4000-8000-000000000000", "123456", ip)); // OTP_INVALID
    record(await driver.request("POST", "/auth/forgot-password/reset", {
      body: { verificationToken: "invalid", newPassword: "new-password-123" }, ip,
    })); // VERIFICATION_TOKEN_INVALID
    record(await driver.request("GET", "/users/me", { ip })); // UNAUTHENTICATED
    record(await signIn("not-an-email", PASSWORD, ip)); // VALIDATION_ERROR

    assert.deepEqual(measured, {
      INVALID_CREDENTIALS: 401,
      REFRESH_TOKEN_INVALID: 401,
      SESSION_NOT_FOUND: 404,
      INVALID_CURRENT_PASSWORD: 403,
      WEAK_PASSWORD: 422,
      OTP_INVALID: 400,
      VERIFICATION_TOKEN_INVALID: 400,
      UNAUTHENTICATED: 401,
      VALIDATION_ERROR: 422,
    });
  });

  test("audit-keys-payloads: keys from closed list, no secrets/raw identifiers (D-AUTH-02)", async () => {
    const user = await signUpUser("audit");
    await signIn(user.identifier, "wrong-password-1", nextIp());
    await signIn(user.identifier, PASSWORD, nextIp());
    const rows = driver.auditRows({ subjectUserId: user.user.id });
    const types = new Set(rows.map((r) => r.event_type));
    for (const expected of ["auth.sign_up", "auth.sign_in"]) {
      assert.ok(types.has(expected), `missing ${expected}: ${[...types]}`);
    }
    const serialised = JSON.stringify(rows);
    assert.ok(!serialised.includes(PASSWORD), "password never audited");
    assert.ok(!serialised.includes(user.identifier), "raw identifier never audited");
    for (const row of rows) {
      assert.match(row.event_type, /^[a-z_]+[.][a-z_]+$/);
      assert.ok(["success", "failure"].includes(row.outcome));
    }
    const otpSent = driver.auditRows({ eventType: "otp.sent" });
    assert.ok(otpSent.every((r) => "purpose" in r.metadata && "suppressed" in r.metadata));
  });

  test("audit-dead-org-keys: ORGANIZATION_* registered but DB check rejects them (D-AUTH-03)", async () => {
    const present = driver.db(
      `SELECT count(*) FROM audit_events WHERE event_type LIKE 'ORGANIZATION%'`,
    );
    assert.equal(present, "0");
    assert.throws(
      () => driver.db(
        `INSERT INTO audit_events (event_type, outcome) VALUES ('ORGANIZATION_CREATED', 'success')`,
      ),
      /audit_events_event_type_format_chk|check/i,
      "dead keys cannot even be written: event_type format check rejects them",
    );
  });

  test("catalogue-coverage: every catalogue case has exactly one test above", () => {
    // Guard against catalogue/test drift; the test names in this file are
    // the case ids. (Self-check only — coverage itself is the run output.)
    assert.equal(CASES.length, 28);
    assert.equal(new Set(CASES.map((c) => c.id)).size, 28);
    assert.ok(CASES.every((c) => c.classification === "keep" || c.classification === "fix"),
      "no unclassified cases remain after S0 measurement");
  });
}
