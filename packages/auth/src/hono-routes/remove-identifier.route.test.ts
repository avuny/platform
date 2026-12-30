import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { createIdentifierService, type IdentifierKeys } from "../identifiers/service.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "../otp/testing.js";
import { createResetService } from "../reset/service.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";
import { createAccountRoutes } from "../hono.js";
import { createIssuanceService } from "../issuance/service.js";

// The HTTP surface of DELETE /auth/identifiers/{identifierId}: the two
// credentials it needs (a bearer token for who is calling, a re-authentication
// proof for how recently they proved it), the session binding that makes a
// proof from one device useless on another, and the refusal that keeps the
// owner from removing their last way in.

const keys: IdentifierKeys & OtpKeys & { accessTokenKey: string; accessTokenKid: string } = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
  identifierHmacKey: "test-hmac-key",
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const primary = "remove-route@example.com";
const secondary = "remove-route-secondary@example.com";
const password = "correct-horse-9";
const origin = "https://erp.example.com";
const ip = "203.0.113.22";

async function setup(withSecondary = true) {
  const otpMem = createMemoryOtpStore();
  const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: primary, isPrimary: true, verifiedAt: new Date(),
    },
    extraIdentifiers: withSecondary
      ? [{ type: "email", valueNormalised: secondary, isPrimary: false, verifiedAt: new Date() }]
      : [],
    passwordHash: await hashPassword(password),
  });
  // The issuance service needs a delivery port even where these suites never
  // assert on a send; without it the account routes cannot be constructed.
  const sink = createMemoryDelivery();
  const pending: Array<() => Promise<void>> = [];
  const clock = { at: new Date("2026-12-29T20:10:00Z") };
  const now = () => clock.at;
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const auth = createAuthService({ store: mem.store, keys, now });
  const reset = createResetService({ store: mem.store, keys, now });
  // Counts calls that reach the guarded removal, so the malformed-id case can
  // assert the shape check stops it before the store rather than trusting a
  // status code that a store-level refusal would also produce.
  const removeCalls = { count: 0 };
  const countingStore = {
    ...mem.store,
    removeIdentifierGuarded: (input: Parameters<typeof mem.store.removeIdentifierGuarded>[0]) => {
      removeCalls.count += 1;
      return mem.store.removeIdentifierGuarded(input);
    },
  };
  const identifiers = createIdentifierService({ store: countingStore, auth, keys, now });
  const issuance = createIssuanceService({
    otp, auth, store: mem.store, delivery: sink.delivery,
    schedule: (task) => { pending.push(task); },
  });
  const app = createAccountRoutes(reset, identifiers, issuance, auth, {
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

  const identifierIdOf = async (value: string) => {
    const found = await mem.store.findIdentifier("email", value);
    if (!found) throw new Error(`identifier ${value} missing`);
    return found.identifier.id;
  };

  return { mem, auth, app, signIn, reauthProof, identifierIdOf, removeCalls };
}

type Setup = Awaited<ReturnType<typeof setup>>;

function remove(
  app: Setup["app"],
  identifierId: string,
  headers: Record<string, string>,
) {
  return app.request(`/auth/identifiers/${identifierId}`, {
    method: "DELETE",
    headers,
  });
}

describe("DELETE /auth/identifiers/{identifierId}", () => {
  it("removes a second sign-in method behind a fresh re-auth proof", async () => {
    const { app, signIn, reauthProof, identifierIdOf, mem } = await setup();
    const session = await signIn();
    const target = await identifierIdOf(secondary);
    const res = await remove(app, target, {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true });
    expect(await mem.store.findIdentifier("email", secondary)).toBeNull();
    expect(await mem.store.findIdentifier("email", primary)).not.toBeNull();
  });

  it("refuses without a bearer token", async () => {
    const { app, signIn, reauthProof, identifierIdOf } = await setup();
    const session = await signIn();
    const res = await remove(app, await identifierIdOf(secondary), {
      origin,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: string }).error).toBe("UNAUTHENTICATED");
  });

  it("answers 400 for a proof that is not usable", async () => {
    const { app, signIn, identifierIdOf } = await setup();
    const session = await signIn();
    const res = await remove(app, await identifierIdOf(secondary), {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": "not-a-proof",
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
  });

  it("answers the declared 422 for an identifierId that cannot be an id", async () => {
    // A non-UUID used to reach Postgres as a malformed uuid and surface as a
    // 500. It is the same "missing" answer an unknown id gets, so the caller
    // learns nothing from the difference.
    const { app, signIn, reauthProof, removeCalls } = await setup();
    const session = await signIn();
    const res = await remove(app, "not-a-uuid", {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toBe("VALIDATION_ERROR");
    // And it never reached the store: the answer came from the shape check, not
    // from a guarded refusal that happened to produce the same status.
    expect(removeCalls.count).toBe(0);
  });

  it("refuses a proof earned on another session", async () => {
    // The binding is the point: a proof proves the person, the session says
    // which device is acting. A proof from the other device must not work.
    const { app, signIn, reauthProof, identifierIdOf, mem } = await setup();
    const acting = await signIn("web");
    const other = await signIn("mobile");
    const res = await remove(app, await identifierIdOf(secondary), {
      origin,
      authorization: `Bearer ${acting.accessToken}`,
      "x-reauth-proof": await reauthProof(other.sessionId, other.identityId),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "VERIFICATION_TOKEN_INVALID",
    );
    // Refused means untouched.
    expect(await mem.store.findIdentifier("email", secondary)).not.toBeNull();
  });

  it("refuses to remove the last sign-in method", async () => {
    const { app, signIn, reauthProof, identifierIdOf, mem } = await setup(false);
    const session = await signIn();
    const res = await remove(app, await identifierIdOf(primary), {
      origin,
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toBe("LAST_IDENTIFIER");
    expect(await mem.store.findIdentifier("email", primary)).not.toBeNull();
  });

  it("refuses a write from a foreign Origin", async () => {
    const { app, signIn, reauthProof, identifierIdOf } = await setup();
    const session = await signIn();
    const res = await remove(app, await identifierIdOf(secondary), {
      origin: "https://evil.example.com",
      authorization: `Bearer ${session.accessToken}`,
      "x-reauth-proof": await reauthProof(session.sessionId, session.identityId),
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe("INVALID_CREDENTIALS");
  });
});
