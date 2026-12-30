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

// The HTTP surface of POST /auth/password/reset: what a client actually sees,
// through the real handler and the real services. The service cases prove the
// transaction's decisions; these prove the route reaches them, maps every
// refusal to the status the OpenAPI document declares, and never answers a
// status it did not declare.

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

const identifier = "reset-route@example.com";
const password = "correct-horse-9";
const newPassword = "another-horse-9";
const origin = "https://erp.example.com";
const ip = "203.0.113.21";

async function setup() {
  // Shared challenge map: these routes spend the proof now (plan 4.4), and
  // the twin fails closed without the map the OTP store writes.
  const otpMem = createMemoryOtpStore();
  const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash: await hashPassword(password),
  });
  // The issuance service needs a delivery port even where these suites never
  // assert on a send; without it the account routes cannot be constructed.
  const sink = createMemoryDelivery();
  const pending: Array<() => Promise<void>> = [];
  const clock = { at: new Date("2026-12-29T20:00:00Z") };
  const now = () => clock.at;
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

  async function proofFor(
    value = identifier,
    purpose: "FORGET_PASSWORD" | "SIGN_UP" = "FORGET_PASSWORD",
  ) {
    const issued = await otp.issue({ purpose, identifier: value, ip, userAgent: "test" });
    if (!issued.ok) throw new Error(issued.error);
    const verified = await otp.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip, userAgent: "test",
    });
    if (!verified.ok) throw new Error(verified.error);
    return verified.data.verificationToken;
  }

  return { mem, auth, app, proofFor };
}

type App = Awaited<ReturnType<typeof setup>>["app"];

function reset(app: App, body: unknown, headers: Record<string, string> = {}) {
  return app.request("/auth/password/reset", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

// D-AUTH-05 says a weak password is a WEAK_PASSWORD refusal that leaves the
// proof usable. The schema used to enforce the strength floor itself, so a
// seven-character password never reached the service and answered
// VALIDATION_ERROR instead - the rule was unreachable on this route (dual
// 6560393933 and 6560415054, blocking 2).
describe("weak password reaches the service rule (D-AUTH-05)", () => {
  it("answers WEAK_PASSWORD, not VALIDATION_ERROR, for a short password", async () => {
    const { app, proofFor } = await setup();
    const token = await proofFor();
    const res = await reset(app, {
      verificationToken: token,
      identifier,
      newPassword: "short12",
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toBe("WEAK_PASSWORD");
  });
});

describe("POST /auth/password/reset", () => {
  it("sets the new password and ends every session", async () => {
    const { app, auth, proofFor } = await setup();
    // Two live sessions, so the count is not the trivial one.
    const first = await auth.signIn({
      identifier, password, platform: "web", ip: null, userAgent: null,
    });
    const second = await auth.signIn({
      identifier, password, platform: "mobile", ip: null, userAgent: null,
    });
    expect(first.ok && second.ok).toBe(true);

    const res = await reset(app, {
      verificationToken: await proofFor(),
      identifier,
      newPassword,
    }, { origin });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { revoked: number }).revoked).toBe(2);

    // The old password no longer signs in; the new one does. This is the
    // criterion in the caller's terms, not the store's.
    const old = await auth.signIn({
      identifier, password, platform: "web", ip: null, userAgent: null,
    });
    expect(old.ok).toBe(false);
    const fresh = await auth.signIn({
      identifier, password: newPassword, platform: "web", ip: null, userAgent: null,
    });
    expect(fresh.ok).toBe(true);
  });

  it("refuses a weak new password with 422 and leaves the proof usable", async () => {
    const { app, proofFor } = await setup();
    const proof = await proofFor();
    // Passes the schema's length floor, fails the service's 72-byte ceiling:
    // the refusal comes from validatePassword, not from request validation.
    const tooLong = "a".repeat(73);
    const weak = await reset(app, {
      verificationToken: proof, identifier, newPassword: tooLong,
    }, { origin });
    expect(weak.status).toBe(422);
    expect(((await weak.json()) as { error: string }).error).toBe("WEAK_PASSWORD");

    // D-AUTH-05: nothing was spent, so the same proof still works.
    const res = await reset(app, {
      verificationToken: proof, identifier, newPassword,
    }, { origin });
    expect(res.status).toBe(200);
  });

  it("answers 400 for a proof that is not usable", async () => {
    const { app } = await setup();
    const garbage = await reset(app, {
      verificationToken: "not-a-proof", identifier, newPassword,
    }, { origin });
    expect(garbage.status).toBe(400);
    expect(((await garbage.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
  });

  it("answers 400 for a proof issued for another purpose", async () => {
    const { app, proofFor } = await setup();
    const signUpProof = await proofFor(identifier, "SIGN_UP");
    const res = await reset(app, {
      verificationToken: signUpProof, identifier, newPassword,
    }, { origin });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
  });

  it("refuses a write from a foreign Origin", async () => {
    const { app, proofFor } = await setup();
    const res = await reset(app, {
      verificationToken: await proofFor(), identifier, newPassword,
    }, { origin: "https://evil.example.com" });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe("INVALID_CREDENTIALS");
  });
});
