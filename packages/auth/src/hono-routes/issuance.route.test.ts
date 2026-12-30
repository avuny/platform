import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { createIdentifierService } from "../identifiers/service.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "../otp/testing.js";
import { createResetService, type ResetKeys } from "../reset/service.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";
import { createAccountRoutes } from "../hono.js";
import { createIssuanceService } from "../issuance/service.js";

// #383: the HTTP surface of the two issuance routes, through the real handlers
// and the real services. These cases exist because the endpoints they feed
// were unreachable without them - the mount issued SIGN_UP proofs only, so no
// client could obtain a FORGET_PASSWORD proof or a session-bound
// REAUTHENTICATE proof (gate 8214102955, dual 005 6557113210, 033 6557160466).
//
// Two properties are the point of this file and both are asserted rather than
// described: the forgot-password answer is identical for a registered and an
// unregistered identifier, and the re-auth send goes only to an identifier the
// caller owns and has verified, with one refusal for every way that can fail.

const keys: ResetKeys & OtpKeys & {
  identifierHmacKey: string;
  accessTokenKey: string;
  accessTokenKid: string;
} = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
  identifierHmacKey: "test-hmac-key",
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const primary = "issuance-primary@example.com";
const unverified = "issuance-unverified@example.com";
const stranger = "issuance-stranger@example.com";
const password = "correct-horse-9";
const origin = "https://erp.example.com";

async function setup() {
  const otpMem = createMemoryOtpStore();
  const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: primary, isPrimary: true, verifiedAt: new Date(),
    },
    extraIdentifiers: [
      { type: "email", valueNormalised: unverified, isPrimary: false, verifiedAt: null },
    ],
    passwordHash: await hashPassword(password),
  });
  // Somebody else, so "not yours" is a real case and not a synonym for "absent".
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: stranger, isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash: await hashPassword(password),
  });
  const clock = { at: new Date("2026-12-29T21:00:00Z") };
  const now = () => clock.at;
  const sink = createMemoryDelivery();
  const pending: Array<() => Promise<void>> = [];
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const auth = createAuthService({ store: mem.store, keys, now });
  const reset = createResetService({ store: mem.store, keys, now });
  const identifiers = createIdentifierService({ store: mem.store, auth, keys, now });
  const issuance = createIssuanceService({
    otp, auth, store: mem.store, delivery: sink.delivery,
    schedule: (task) => { pending.push(task); },
  });
  const app = createAccountRoutes(reset, identifiers, issuance, {
    allowedOrigins: [origin],
  });

  const flush = async () => {
    for (const task of pending.splice(0)) await task();
  };

  // Every request flushes the scheduled delivery first: a send is only real
  // once the delivery port has run, so a test that reads the sink before that
  // would assert on nothing.
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    await flush();
    return res;
  };

  const signIn = async () => {
    const result = await auth.signIn({
      identifier: primary, password, platform: "web", ip: null, userAgent: null,
    });
    if (!result.ok) throw new Error(`sign-in failed: ${result.error}`);
    return result.data;
  };

  return { mem, otpMem, sink, app, post, signIn, clock };
}

describe("POST /auth/password/forgot (#383)", () => {
  it("answers the same 202 whether or not an account exists", async () => {
    const { sink, post } = await setup();
    const known = await post("/auth/password/forgot", { identifier: primary }, { origin });
    expect(known.status).toBe(202);
    const knownBody = (await known.json()) as Record<string, unknown>;

    const unknown = await post(
      "/auth/password/forgot",
      { identifier: "nobody@example.com" },
      { origin },
    );
    expect(unknown.status).toBe(202);
    const unknownBody = (await unknown.json()) as Record<string, unknown>;

    // Same status, same keys, and neither carries a code: the response cannot
    // be used to tell a registered address from an unregistered one.
    expect(Object.keys(unknownBody).sort()).toEqual(Object.keys(knownBody).sort());
    const code = sink.sent[0]!.code;
    expect(JSON.stringify(knownBody)).not.toContain(code);
    // Scope 1 policy (relay seat 14:00 EET 30 Dec, main acting for Khaled,
    // default pending Khaled's own product ruling): only a verified identifier
    // of a real account is
    // delivered to. The unknown address got a decoy - a challenge and a 202,
    // and nothing in its inbox - which is what stops this being a mail cannon
    // and a code the caller can never receive.
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]!.to).toBe(primary);
    expect(sink.sent.some((sent) => sent.to === "nobody@example.com")).toBe(false);
  });

  it("delivers to the normalised identifier, not the raw string typed", async () => {
    const { sink, post } = await setup();
    // Padded and mixed case: the lookup finds the account by the normalised
    // value, so the delivery has to be addressed to that same value. Every
    // other case here uses an already-normalised string and could not catch it.
    const res = await post(
      "/auth/password/forgot",
      { identifier: "  Issuance-Primary@Example.COM  " },
      { origin },
    );
    expect(res.status).toBe(202);
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]!.to).toBe(primary);
  });

  it("records the decoy in the audit trail without changing the answer", async () => {
    // The OTP service writes its audit rows through the OTP store, which is why
    // this is `otpMem.audit` and not the auth store's: the send family owns
    // those rows.
    const { otpMem, post } = await setup();
    const res = await post(
      "/auth/password/forgot",
      { identifier: "nobody@example.com" },
      { origin },
    );
    expect(res.status).toBe(202);
    const decoy = otpMem.audit.filter(
      (row) => (row.metadata as { reason?: string } | undefined)?.reason === "decoy_not_delivered",
    );
    // A spray against addresses that do not exist has to be visible to an
    // operator even though the response is deliberately identical.
    expect(decoy).toHaveLength(1);
    expect(decoy[0]!.outcome).toBe("failure");
    expect(((await res.json()) as Record<string, unknown>).challengeId).toBeTruthy();
  });

  it("delivers nothing to an unverified identifier, and answers the same 202", async () => {
    const { sink, post } = await setup();
    const res = await post("/auth/password/forgot", { identifier: unverified }, { origin });
    expect(res.status).toBe(202);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["challengeId", "expiresAt", "resendAvailableAt"]);
    // The unverified address is the one nobody has proved they own: a decoy
    // challenge and no delivery, and the same answer as a verified address.
    expect(sink.sent).toHaveLength(0);
  });

  it("refuses a foreign Origin before it issues anything", async () => {
    const { sink, post } = await setup();
    const res = await post(
      "/auth/password/forgot",
      { identifier: primary },
      { origin: "https://evil.example.com" },
    );
    expect(res.status).toBe(403);
    expect(sink.sent).toHaveLength(0);
  });
});

// Gate 8219804926 finding 1: on a Worker the send has to be retained by the
// request's own `waitUntil`. The default was a detached task, and an isolate
// can be torn down after the 202 is on the wire, so the client would get a
// challenge for a code that never left. These cases pass a waitUntil spy and
// assert the send is in it and has not already run.
// The route checklist asks for a test per declared status. Both routes declare
// 429 with two codes, and until now neither had a case: the rate limits were
// inherited from the OTP service and asserted only there.
describe("declared 429s (#383 route checklist)", () => {
  it("answers a resend inside the cooldown with OTP_RESEND_TOO_SOON, on both endpoints", async () => {
    const { post, signIn } = await setup();
    const session = await signIn();

    const firstForgot = await post("/auth/password/forgot", { identifier: primary }, { origin });
    expect(firstForgot.status).toBe(202);
    const secondForgot = await post("/auth/password/forgot", { identifier: primary }, { origin });
    expect(secondForgot.status).toBe(429);
    expect(((await secondForgot.json()) as { error: string }).error).toBe("OTP_RESEND_TOO_SOON");

    const headers = { origin, authorization: `Bearer ${session.accessToken}` };
    const firstReAuth = await post("/auth/re-auth", { identifier: primary }, headers);
    expect(firstReAuth.status).toBe(202);
    const secondReAuth = await post("/auth/re-auth", { identifier: primary }, headers);
    expect(secondReAuth.status).toBe(429);
    expect(((await secondReAuth.json()) as { error: string }).error).toBe("OTP_RESEND_TOO_SOON");
  });

  it("answers past the hourly send cap with OTP_RATE_LIMITED", async () => {
    const { post, clock } = await setup();
    // The cap is per identifier and purpose per hour, and the cooldown answers
    // first for a repeat inside a minute, so the clock moves past the cooldown
    // between sends and stays inside the same hour window.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const allowed = await post("/auth/password/forgot", { identifier: primary }, { origin });
      expect(allowed.status).toBe(202);
      clock.at = new Date(clock.at.getTime() + 61_000);
    }
    const refused = await post("/auth/password/forgot", { identifier: primary }, { origin });
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { error: string }).error).toBe("OTP_RATE_LIMITED");
  });
});

describe("issuance delivery is retained by the request (#383 F1)", () => {
  const postRetained = (
    app: ReturnType<typeof createAccountRoutes>,
    path: string,
    body: unknown,
    headers: Record<string, string>,
    retained: Array<Promise<unknown>>,
  ) =>
    app.request(
      path,
      {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      },
      {},
      {
        waitUntil: (promise: Promise<unknown>) => {
          retained.push(promise);
        },
        passThroughOnException: () => {},
        props: {},
      } as never,
    );

  it("hands the forgot-password send to waitUntil instead of detaching it", async () => {
    const { app, sink } = await setup();
    const retained: Array<Promise<unknown>> = [];
    const res = await postRetained(
      app, "/auth/password/forgot", { identifier: primary }, { origin }, retained,
    );
    expect(res.status).toBe(202);
    // `waitUntil` retains a promise; it does not defer it. So the proof is that
    // the send was handed to the request's context at all: detached, nothing
    // would be retained and the isolate could die with the code in flight.
    expect(retained).toHaveLength(1);
    await Promise.all(retained);
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]!.to).toBe(primary);
  });

  it("hands the re-auth send to waitUntil too", async () => {
    const { app, sink, signIn } = await setup();
    const session = await signIn();
    const retained: Array<Promise<unknown>> = [];
    const res = await postRetained(
      app,
      "/auth/re-auth",
      { identifier: primary },
      { origin, authorization: `Bearer ${session.accessToken}` },
      retained,
    );
    expect(res.status).toBe(202);
    expect(retained).toHaveLength(1);
    await Promise.all(retained);
    expect(sink.sent).toHaveLength(1);
  });
});

describe("POST /auth/re-auth (#383)", () => {
  it("sends to the caller's own verified identifier", async () => {
    const { sink, post, signIn } = await setup();
    const session = await signIn();
    const res = await post(
      "/auth/re-auth",
      { identifier: primary },
      { origin, authorization: `Bearer ${session.accessToken}` },
    );
    expect(res.status).toBe(202);
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]!.to).toBe(primary);
  });

  it("refuses without a bearer", async () => {
    const { sink, post } = await setup();
    const res = await post("/auth/re-auth", { identifier: primary }, { origin });
    expect(res.status).toBe(401);
    expect(sink.sent).toHaveLength(0);
  });

  it("refuses an identifier the caller does not own, and one it has not verified", async () => {
    const { sink, post, signIn } = await setup();
    const session = await signIn();
    const headers = { origin, authorization: `Bearer ${session.accessToken}` };

    for (const value of [stranger, unverified]) {
      const res = await post("/auth/re-auth", { identifier: value }, headers);
      expect(res.status).toBe(422);
      expect(((await res.json()) as { error: string }).error).toBe("VALIDATION_ERROR");
    }
    // One answer for both, and nothing was sent to either address: this cannot
    // be used to learn whether an address exists or is verified.
    expect(sink.sent).toHaveLength(0);
  });
});
