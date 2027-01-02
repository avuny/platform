import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { otpPolicy } from "../otp/policy.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryOtpStore } from "../otp/testing.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";
import { createIdentifierService, type IdentifierKeys } from "./service.js";

// S3 identifier removal (issue #12). Two criteria are exercised here: a
// sensitive action refused without fresh re-authentication, and the last
// verified sign-in method refused rather than removed. The parallel case - two
// removals racing for the last two identifiers - is Postgres-only and lives in
// the drizzle race suite ("keeps the last verified identifier when two
// removals race").

const keys: IdentifierKeys & OtpKeys = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
  identifierHmacKey: "test-hmac-key",
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const primary = "primary@example.com";
const secondary = "secondary@example.com";
const password = "correct-horse-9";
const ip = "203.0.113.11";

async function setup() {
  // Shared challenge map, same one-database argument as the reset suite: the
  // removal spends the re-auth proof's challenge (plan 4.4).
  const otpMem = createMemoryOtpStore();
  const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
  const identity = mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: primary, isPrimary: true, verifiedAt: new Date(),
    },
    extraIdentifiers: [
      { type: "email", valueNormalised: secondary, isPrimary: false, verifiedAt: new Date() },
    ],
    passwordHash: await hashPassword(password),
  });
  const clock = { at: new Date("2026-12-29T19:30:00Z") };
  const now = () => clock.at;
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const auth = createAuthService({ store: mem.store, keys, now });
  const identifiers = createIdentifierService({ store: mem.store, keys, now });

  const signedIn = await auth.signIn({
    identifier: primary, password, platform: "web", ip: null, userAgent: null,
  });
  if (!signedIn.ok) throw new Error(`sign-in failed: ${signedIn.error}`);
  const session = signedIn.data;

  async function reauthProof(identityId = identity.id, sessionId = session.sessionId) {
    const issued = await otp.issue({
      purpose: "REAUTHENTICATE", identifier: primary, identityId, sessionId, ip, userAgent: "test",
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

  const proved = await auth.requireAuth(session.accessToken);
  if (!proved.ok) throw new Error(`requireAuth failed: ${proved.error}`);
  return {
    mem, clock, identifiers, auth, signedIn: session, caller: proved.data,
    reauthProof, identifierIdOf,
  };
}

describe("remove identifier (S3, fresh re-auth and the last method)", () => {
  it("removes a second identifier when the caller holds a fresh re-auth proof", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem, caller } = await setup();
    const result = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(true);
    expect(await mem.store.findIdentifier("email", secondary)).toBeNull();
    expect(await mem.store.findIdentifier("email", primary)).not.toBeNull();
  });

  it("refuses without a re-auth proof", async () => {
    const { identifiers, signedIn, identifierIdOf, mem, caller } = await setup();
    const result = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(secondary),
      reauthProof: null,
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
    expect(await mem.store.findIdentifier("email", secondary)).not.toBeNull();
  });

  it("refuses a proof earned for another session", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, caller } = await setup();
    const result = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(undefined, "00000000-0000-7000-8000-000000000000"),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses a proof earned for another identity", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, caller } = await setup();
    const result = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof("00000000-0000-7000-8000-000000000000"),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses an expired re-auth proof", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, clock, caller } = await setup();
    const proof = await reauthProof();
    clock.at = new Date(clock.at.getTime() + 60 * 60 * 1000);
    const result = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(secondary),
      reauthProof: proof,
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses to remove the primary identifier while no promote rule exists", async () => {
    // Review finding 4: the primary is refused rather than removed, because
    // nothing would promote a replacement and a primary-less identity cannot be
    // repaired from the UI. Conservative and reversible: a promote flow can
    // loosen this, and the proof is not spent by the refusal.
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem, caller } = await setup();
    const result = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(primary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("LAST_IDENTIFIER");
    expect(await mem.store.findIdentifier("email", primary)).not.toBeNull();
    expect(await mem.store.findIdentifier("email", secondary)).not.toBeNull();
  });

  it("refuses to remove the last verified identifier", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem, clock, caller } = await setup();
    const first = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(first.ok).toBe(true);

    // A second re-auth inside the resend cooldown is refused as a resend, so
    // the clock moves past it before the caller asks again.
    clock.at = new Date(clock.at.getTime() + (otpPolicy.resendCooldownSeconds + 1) * 1000);
    const last = await identifiers.removeIdentifier({
      caller,
      identifierId: await identifierIdOf(primary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(last.ok).toBe(false);
    if (last.ok) return;
    expect(last.error).toBe("LAST_IDENTIFIER");
    expect(await mem.store.findIdentifier("email", primary)).not.toBeNull();
  });
});

// The same single-use rule on the removal path: one REAUTHENTICATE proof must
// not authorise a second sensitive action inside its TTL.
describe("removal proof single use (plan 4.4)", () => {
  it("refuses to spend the same re-auth proof twice", async () => {
    const otpMem = createMemoryOtpStore();
    const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
    const identity = mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: primary, isPrimary: true, verifiedAt: new Date(),
      },
      extraIdentifiers: [
        { type: "email", valueNormalised: secondary, isPrimary: false, verifiedAt: new Date() },
        { type: "email", valueNormalised: "tertiary@example.com", isPrimary: false, verifiedAt: new Date() },
      ],
      passwordHash: await hashPassword(password),
    });
    const clock = { at: new Date("2026-12-29T19:30:00Z") };
    const now = () => clock.at;
    const otp = createOtpService({ store: otpMem.store, keys, now });
    const auth = createAuthService({ store: mem.store, keys, now });
    const identifiers = createIdentifierService({ store: mem.store, keys, now });

    const signedIn = await auth.signIn({
      identifier: primary, password, platform: "web", ip: null, userAgent: null,
    });
    if (!signedIn.ok) throw new Error(`sign-in failed: ${signedIn.error}`);
    const session = signedIn.data;
    const proved = await auth.requireAuth(session.accessToken);
    if (!proved.ok) throw new Error(`requireAuth failed: ${proved.error}`);
    const caller = proved.data;

    const issued = await otp.issue({
      purpose: "REAUTHENTICATE", identifier: primary, identityId: identity.id,
      sessionId: session.sessionId, ip, userAgent: "test",
    });
    if (!issued.ok) throw new Error(issued.error);
    const verified = await otp.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip, userAgent: "test",
    });
    if (!verified.ok) throw new Error(verified.error);
    const proof = verified.data.verificationToken;

    const idOf = async (value: string) => {
      const found = await mem.store.findIdentifier("email", value);
      if (!found) throw new Error(`identifier ${value} missing`);
      return found.identifier.id;
    };

    const first = await identifiers.removeIdentifier({
      caller,
      identifierId: await idOf(secondary),
      reauthProof: proof,
      ip, userAgent: "test",
    });
    expect(first.ok).toBe(true);

    const second = await identifiers.removeIdentifier({
      caller,
      identifierId: await idOf("tertiary@example.com"),
      reauthProof: proof,
      ip, userAgent: "test",
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error).toBe("VERIFICATION_TOKEN_INVALID");
  });
});
