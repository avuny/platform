import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";

// A defect in shipped behaviour, found while building identifier add (#12):
// sign-in read the identifier, the password and the identity status, and never
// read `verified_at`. Any identifier row that reached `verified_at = null` was
// therefore a working sign-in method for anyone holding the identity's
// password. This test is written against that hole directly, without the add
// route behind it, so the fix proves itself independently of the feature.

const keys = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
  identifierHmacKey: "test-hmac-key",
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const password = "correct-horse-9";
const verified = "verified-signin@example.com";
const unverified = "unverified-signin@example.com";

async function setup() {
  const mem = createMemoryAuthStore();
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: verified, isPrimary: true, verifiedAt: new Date(),
    },
    extraIdentifiers: [
      { type: "email", valueNormalised: unverified, isPrimary: false, verifiedAt: null },
    ],
    passwordHash: await hashPassword(password),
  });
  const auth = createAuthService({
    store: mem.store, keys, now: () => new Date("2026-12-29T20:10:00Z"),
  });
  return { mem, auth };
}

describe("sign-in through an identifier that was never verified", () => {
  it("refuses it with the same answer a wrong password gets", async () => {
    const { auth, mem } = await setup();
    const attempt = await auth.signIn({
      identifier: unverified, password, platform: "web", ip: null, userAgent: null,
    });
    // The assertion that could fail: before the fix this succeeded and minted a
    // session, because sign-in never read verified_at.
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error).toBe("INVALID_CREDENTIALS");
    // The operator's half: the refusal is recorded, and recorded as this reason
    // rather than as a wrong password. Without this the audit write could be
    // dropped and every other assertion here would still pass.
    const failure = mem.audit.find(
      (row) => row.eventType === "auth.sign_in" && row.outcome === "failure",
    );
    expect(failure?.metadata?.reason).toBe("unverified_identifier");
  });

  it("keeps the password check ahead of the verified_at check", async () => {
    const { auth, mem } = await setup();
    // A wrong password through the unverified identifier must be refused as a
    // wrong password, not as an unverified identifier. If someone hoists the
    // verified_at check above the password check, this reason flips - and
    // sign-in then answers faster, and differently, for unverified rows than
    // for wrong passwords, which is a timing and audit signal telling an
    // attacker which identifiers exist unverified. Every other test here stays
    // green under that hoist; this one does not.
    const attempt = await auth.signIn({
      identifier: unverified, password: "wrong-password-9", platform: "web", ip: null, userAgent: null,
    });
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error).toBe("INVALID_CREDENTIALS");
    const failure = mem.audit.find(
      (row) => row.eventType === "auth.sign_in" && row.outcome === "failure",
    );
    expect(failure?.metadata?.reason).toBe("wrong_password");
  });

  it("refuses an unverified phone number too", async () => {
    // The type-aware rule is email AND phone, not email only: a phone number is
    // verifiable by OTP, so an unverified one is refused exactly as an email is
    // (review N1 at 25b7a13b).
    //
    // The number is the repository's placeholder, not a real one: this fixture
    // carried the owner's own mobile number, which is his data and not this
    // repo's, and it was replaced with the same-shape placeholder the messaging
    // tests use.
    //
    // Non-primary on purpose: the Postgres schema refuses a primary identifier
    // with a null verified_at, so seeding a primary one would prove the rule on a
    // row only the memory store can hold (advisory pass at 01f12346).
    const mem = createMemoryAuthStore();
    mem.seedIdentity({
      identifier: {
        type: "phone", valueNormalised: "+201000000000", isPrimary: false, verifiedAt: null,
      },
      passwordHash: await hashPassword(password),
    });
    const auth = createAuthService({
      store: mem.store, keys, now: () => new Date("2026-12-29T20:10:00Z"),
    });
    const attempt = await auth.signIn({
      identifier: "+201000000000", password, platform: "web", ip: null, userAgent: null,
    });
    expect(attempt.ok).toBe(false);
    if (!attempt.ok) expect(attempt.error).toBe("INVALID_CREDENTIALS");
    const failure = mem.audit.find(
      (row) => row.eventType === "auth.sign_in" && row.outcome === "failure",
    );
    expect(failure?.metadata?.reason).toBe("unverified_identifier");
  });

  it("still signs in through a username whose verified_at is null", async () => {
    // Books' data model permits null verified_at for usernames only, because a
    // username cannot receive an OTP. A blanket null check would lock that
    // method out - review B1 at 018873e9, which the email-only tests missed.
    //
    // Non-primary on purpose: the Postgres schema refuses a primary row with a
    // null verified_at (`not isPrimary or verifiedAt is not null`, schema.ts),
    // so a primary fixture here would prove the rule on a row production cannot
    // hold. This is the shape a real username actually has.
    const mem = createMemoryAuthStore();
    mem.seedIdentity({
      identifier: {
        type: "username", valueNormalised: "khaled.ops", isPrimary: false, verifiedAt: null,
      },
      passwordHash: await hashPassword(password),
    });
    const auth = createAuthService({
      store: mem.store, keys, now: () => new Date("2026-12-29T20:10:00Z"),
    });
    const attempt = await auth.signIn({
      identifier: "khaled.ops", password, platform: "web", ip: null, userAgent: null,
    });
    expect(attempt.ok).toBe(true);
  });

  it("still signs in through the verified identifier", async () => {
    const { auth } = await setup();
    const attempt = await auth.signIn({
      identifier: verified, password, platform: "web", ip: null, userAgent: null,
    });
    // The refusal is not blanket: the same identity, the same password, a
    // verified method - that is what proves the check is about verified_at and
    // not about the identity or the password.
    expect(attempt.ok).toBe(true);
  });
});
