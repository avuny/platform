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
const unverified = "unverified@example.com";
const usernameValue = "khaled";

// `unverifiedIdentifier` seeds a third row that was never verified, for the
// set-primary case: the schema forbids an unverified primary, so the service has
// to refuse that target rather than let the write fail as a constraint error.
// Off by default, so every existing case seeds exactly what it seeded before.
async function setup(options: { unverifiedIdentifier?: boolean; username?: boolean } = {}) {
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
      ...(options.unverifiedIdentifier
        ? [{ type: "email" as const, valueNormalised: unverified, isPrimary: false, verifiedAt: null }]
        : []),
      ...(options.username
        ? [{ type: "username" as const, valueNormalised: usernameValue, isPrimary: false, verifiedAt: new Date() }]
        : []),
    ],
    passwordHash: await hashPassword(password),
  });
  const clock = { at: new Date("2026-12-29T19:30:00Z") };
  const now = () => clock.at;
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const auth = createAuthService({ store: mem.store, keys, now });
  const identifiers = createIdentifierService({ store: mem.store, auth, keys, now });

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

  return { mem, clock, identifiers, auth, signedIn: session, reauthProof, identifierIdOf };
}

describe("remove identifier (S3, fresh re-auth and the last method)", () => {
  it("removes a second identifier when the caller holds a fresh re-auth proof", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem } = await setup();
    const result = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(true);
    expect(await mem.store.findIdentifier("email", secondary)).toBeNull();
    expect(await mem.store.findIdentifier("email", primary)).not.toBeNull();
  });

  it("refuses without a re-auth proof", async () => {
    const { identifiers, signedIn, identifierIdOf, mem } = await setup();
    const result = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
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
    const { identifiers, signedIn, reauthProof, identifierIdOf } = await setup();
    const result = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(undefined, "00000000-0000-7000-8000-000000000000"),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses a proof earned for another identity", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf } = await setup();
    const result = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof("00000000-0000-7000-8000-000000000000"),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses an expired re-auth proof", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, clock } = await setup();
    const proof = await reauthProof();
    clock.at = new Date(clock.at.getTime() + 60 * 60 * 1000);
    const result = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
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
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem } = await setup();
    const result = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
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
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem, clock } = await setup();
    const first = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(first.ok).toBe(true);

    // A second re-auth inside the resend cooldown is refused as a resend, so
    // the clock moves past it before the caller asks again.
    clock.at = new Date(clock.at.getTime() + (otpPolicy.resendCooldownSeconds + 1) * 1000);
    const last = await identifiers.removeIdentifier({
      accessToken: signedIn.accessToken,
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
    const identifiers = createIdentifierService({ store: mem.store, auth, keys, now });

    const signedIn = await auth.signIn({
      identifier: primary, password, platform: "web", ip: null, userAgent: null,
    });
    if (!signedIn.ok) throw new Error(`sign-in failed: ${signedIn.error}`);
    const session = signedIn.data;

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
      accessToken: session.accessToken,
      identifierId: await idOf(secondary),
      reauthProof: proof,
      ip, userAgent: "test",
    });
    expect(first.ok).toBe(true);

    const second = await identifiers.removeIdentifier({
      accessToken: session.accessToken,
      identifierId: await idOf("tertiary@example.com"),
      reauthProof: proof,
      ip, userAgent: "test",
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error).toBe("VERIFICATION_TOKEN_INVALID");
  });
});

// S3 set-primary (issue #12). The criterion this slice answers is the one the
// plan states for every sensitive action - fresh re-authentication, one proof
// per action, and a refusal that changes nothing leaves the proof usable - plus
// the schema's own rule that a primary has to be a verified row.
//
// The open owner decision is the promote rule for *removing* a primary. Nothing
// here depends on it: promotion is explicit, and a future rule would call the
// same guarded promotion from the removal path rather than changing this one.
describe("set primary identifier (S3, fresh re-auth)", () => {
  it("promotes a verified identifier and unsets the previous primary", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem } = await setup();
    const result = await identifiers.setPrimaryIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(true);
    const promoted = await mem.store.findIdentifier("email", secondary);
    const demoted = await mem.store.findIdentifier("email", primary);
    expect(promoted?.identifier.isPrimary).toBe(true);
    expect(demoted?.identifier.isPrimary).toBe(false);
  });

  it("refuses without a re-auth proof, and leaves the primary where it was", async () => {
    const { identifiers, signedIn, identifierIdOf, mem } = await setup();
    const result = await identifiers.setPrimaryIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(secondary),
      reauthProof: null,
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
    expect((await mem.store.findIdentifier("email", secondary))?.identifier.isPrimary).toBe(false);
    expect((await mem.store.findIdentifier("email", primary))?.identifier.isPrimary).toBe(true);
  });

  it("refuses a proof earned for another session", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf } = await setup();
    const result = await identifiers.setPrimaryIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(secondary),
      reauthProof: await reauthProof(undefined, "00000000-0000-4000-8000-000000000000"),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses an unverified identifier, so a value that cannot sign in cannot be primary", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf, mem } = await setup({
      unverifiedIdentifier: true,
    });
    const result = await identifiers.setPrimaryIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(unverified),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VALIDATION_ERROR");
    expect((await mem.store.findIdentifier("email", unverified))?.identifier.isPrimary).toBe(false);
    expect((await mem.store.findIdentifier("email", primary))?.identifier.isPrimary).toBe(true);
  });

  it("answers a no-op as success when the identifier is already primary", async () => {
    const { identifiers, signedIn, reauthProof, identifierIdOf } = await setup();
    const result = await identifiers.setPrimaryIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: await identifierIdOf(primary),
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(true);
  });

  it("refuses an identifier that belongs to nobody as the same validation error", async () => {
    const { identifiers, signedIn, reauthProof } = await setup();
    const result = await identifiers.setPrimaryIdentifier({
      accessToken: signedIn.accessToken,
      identifierId: "00000000-0000-4000-8000-000000000000",
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VALIDATION_ERROR");
  });
});

// S3 usernames (issue #12). The mechanics are what this exercises; the policy
// is unruled and stated in one place. What is certain: a username is an
// identifier, so changing it is a sensitive action - fresh re-auth proof bound
// to this identity and session - and the new value is stored unverified,
// because a value nobody verified is not a sign-in method.
describe("change username (S3, fresh re-auth, policy default named)", () => {
  it("changes the username with a fresh proof and stores the new value unverified", async () => {
    const { identifiers, signedIn, reauthProof, mem } = await setup({ username: true });
    const result = await identifiers.changeUsername({
      accessToken: signedIn.accessToken,
      username: "khaled-e",
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(true);
    expect(await mem.store.findIdentifier("username", usernameValue)).toBeNull();
    const changed = await mem.store.findIdentifier("username", "khaled-e");
    expect(changed).not.toBeNull();
    // The conservative default: the new value has been verified by nobody, so
    // it is stored unverified and cannot sign in until a verify step says so.
    expect(changed?.identifier.verifiedAt).toBeNull();
  });

  it("refuses without a re-auth proof and leaves the username alone", async () => {
    const { identifiers, signedIn, mem } = await setup({ username: true });
    const result = await identifiers.changeUsername({
      accessToken: signedIn.accessToken,
      username: "khaled-e",
      reauthProof: null,
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
    expect(await mem.store.findIdentifier("username", usernameValue)).not.toBeNull();
  });

  it("refuses a value that is not a username shape", async () => {
    const { identifiers, signedIn, reauthProof, mem } = await setup({ username: true });
    const result = await identifiers.changeUsername({
      accessToken: signedIn.accessToken,
      username: "not-a-username@example.com",
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VALIDATION_ERROR");
    expect(await mem.store.findIdentifier("username", usernameValue)).not.toBeNull();
  });

  it("refuses when the identity has no username to change", async () => {
    const { identifiers, signedIn, reauthProof } = await setup();
    const result = await identifiers.changeUsername({
      accessToken: signedIn.accessToken,
      username: "khaled-e",
      reauthProof: await reauthProof(),
      ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VALIDATION_ERROR");
  });
});
