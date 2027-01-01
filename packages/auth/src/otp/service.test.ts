import { describe, expect, it } from "vitest";
import { createOtpService, type OtpKeys } from "./service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "./testing.js";
import { verifyProof } from "../crypto/otp.js";

const keys: OtpKeys = {
  otpSecret: "test-otp-secret", keyVersion: 1,
  proofSecret: "test-proof-secret", proofKid: "p1",
};

async function setup(clock = { at: new Date("2026-12-23T10:00:00Z") }) {
  const mem = createMemoryOtpStore();
  const sink = createMemoryDelivery();
  const service = createOtpService({
    store: mem.store, keys, now: () => clock.at,
  });
  return { mem, sink, service, clock };
}

const issueInput = {
  purpose: "SIGN_UP" as const,
  identifier: "User@Example.com",
  ip: "203.0.113.7",
  userAgent: "test",
};

describe("issue (ruling §2: reserve both, close-then-insert, cooldown)", () => {
  it("issues a six-digit code, writes auth.otp_sent, and closes the previous challenge", async () => {
    const { mem, service, clock } = await setup();
    const first = await service.issue(issueInput);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data.code).toMatch(/^[1-9][0-9]{5}$/);
    // No success audit before delivery (B5): it is written by confirmSent.
    expect(mem.audit.filter((e) => e.eventType === "otp.sent")).toHaveLength(0);
    await service.confirmSent({
      challengeId: first.data.challengeId, purpose: "SIGN_UP",
      identifier: issueInput.identifier, ip: issueInput.ip, userAgent: issueInput.userAgent,
    });
    expect(mem.audit.filter((e) => e.eventType === "otp.sent")).toHaveLength(1);

    // Second send after the cooldown: the pending row is closed, not left live.
    clock.at = new Date(clock.at.getTime() + 61_000);
    const second = await service.issue(issueInput);
    expect(second.ok).toBe(true);
    const rows = [...mem.challenges.values()];
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.consumedAt === null)).toHaveLength(1);
  });

  it("refuses a resend inside the cooldown", async () => {
    const { service } = await setup();
    await service.issue(issueInput);
    expect(await service.issue(issueInput)).toMatchObject({
      ok: false, error: "OTP_RESEND_TOO_SOON",
    });
  });

  it("rate-limits at the identifier cap and gives the identifier reservation back", async () => {
    const { mem, service, clock } = await setup();
    // Five sends for five different purposes/identifiers is not the cap;
    // the cap is per identifier and purpose, so drive it directly.
    for (let i = 0; i < 5; i++) {
      clock.at = new Date(clock.at.getTime() + 61_000);
      await service.issue(issueInput);
    }
    clock.at = new Date(clock.at.getTime() + 61_000);
    expect(await service.issue(issueInput)).toMatchObject({
      ok: false, error: "OTP_RATE_LIMITED",
    });
    // A different identifier from the same IP is still allowed: the IP
    // counter has room, and the rejected request released its identifier
    // reservation.
    clock.at = new Date(clock.at.getTime() + 61_000);
    expect(await service.issue({ ...issueInput, identifier: "other@example.com" })).toMatchObject({ ok: true });
    expect(mem.challenges.size).toBeGreaterThan(0);
  });
});

describe("verify (attempt counted before the comparison)", () => {
  it("verifies the right code, issues a proof bound to purpose and identifier, and marks verified", async () => {
    const { mem, service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    const result = await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code,
      ip: "203.0.113.7", userAgent: "test",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const payload = verifyProof(
      keys.proofSecret, result.data.verificationToken, new Date("2026-12-23T10:00:00Z"),
    );
    expect(payload).toMatchObject({ jti: issued.data.challengeId, purpose: "SIGN_UP" });
    expect(mem.challenges.get(issued.data.challengeId)?.verifiedAt).not.toBeNull();
  });

  it("counts the attempt, audits the failure, and kills the challenge at the cap", async () => {
    const { mem, service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    const wrong = "000000" === issued.data.code ? "111111" : "000000";
    for (let i = 1; i < 5; i++) {
      expect(await service.verify({
        challengeId: issued.data.challengeId, code: wrong,
        ip: null, userAgent: null,
      })).toMatchObject({ ok: false, error: "OTP_INVALID" });
    }
    expect(await service.verify({
      challengeId: issued.data.challengeId, code: wrong, ip: null, userAgent: null,
    })).toMatchObject({ ok: false, error: "OTP_ATTEMPTS_EXCEEDED" });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).not.toBeNull();
    expect(mem.audit.filter((e) => e.eventType === "otp.verify_failed").length).toBeGreaterThanOrEqual(4);
  });

  it("refuses an expired or already consumed challenge", async () => {
    const { mem, service, clock } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    clock.at = new Date(clock.at.getTime() + 11 * 60_000);
    expect(await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    })).toMatchObject({ ok: false, error: "OTP_EXPIRED" });
    const row = mem.challenges.get(issued.data.challengeId)!;
    row.expiresAt = new Date(clock.at.getTime() + 60_000);
    row.consumedAt = new Date();
    expect(await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    })).toMatchObject({ ok: false, error: "OTP_EXPIRED" });
  });
});

describe("consumeProof (D-AUTH-07 single use, #412 identity binding)", () => {
  it("consumes once for the bound identity, and a replay fails", async () => {
    const { mem, service } = await setup();
    // Generic spend fixture uses a non-sign-up purpose (#437): sign-up
    // redemption is the dedicated purpose-bound flow, never this one.
    const issued = await service.issue({
      ...issueInput, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    });
    if (!issued.ok) throw new Error("issue failed");
    await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    })).toMatchObject({ ok: true });
    // Replay: the same binding a second time is refused (single-use).
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).not.toBeNull();
  });

  it("refuses a cross-identity spend and leaves the challenge spendable", async () => {
    const { mem, service } = await setup();
    const issued = await service.issue({
      ...issueInput, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    });
    if (!issued.ok) throw new Error("issue failed");
    await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD", identityId: "identity-2",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).toBeNull();
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    })).toMatchObject({ ok: true });
  });

  it("refuses a generic spend of an identity-less (sign-up) challenge", async () => {
    const { mem, service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    // Presenting any identity cannot spend it: sign-up redeems through
    // its dedicated purpose-bound flow, never this generic operation.
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "SIGN_UP", identityId: "identity-1",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).toBeNull();
  });

  it("refuses a sessionless re-auth spend, and spends session-bound re-auth once", async () => {
    const { mem, service } = await setup();
    // Plan 4.4: re-auth is identity- and session-bound. A
    // REAUTHENTICATE challenge issued with no session can never be
    // spent generically - not sessionless (null/null), not by
    // presenting a session after the fact.
    const sessionless = await service.issue({
      ...issueInput, purpose: "REAUTHENTICATE", identityId: "identity-1",
    });
    if (!sessionless.ok) throw new Error("issue failed");
    await service.verify({
      challengeId: sessionless.data.challengeId, code: sessionless.data.code,
      ip: null, userAgent: null,
    });
    expect(await service.consumeProof({
      challengeId: sessionless.data.challengeId, purpose: "REAUTHENTICATE",
      identityId: "identity-1",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(await service.consumeProof({
      challengeId: sessionless.data.challengeId, purpose: "REAUTHENTICATE",
      identityId: "identity-1", sessionId: "session-1",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(mem.challenges.get(sessionless.data.challengeId)?.consumedAt).toBeNull();

    // The same purpose bound to a session spends for that session,
    // exactly once; omitting the session is refused.
    const bound = await service.issue({
      ...issueInput, identifier: "bound@example.com", purpose: "REAUTHENTICATE",
      identityId: "identity-1", sessionId: "session-1",
    });
    if (!bound.ok) throw new Error("issue failed");
    await service.verify({
      challengeId: bound.data.challengeId, code: bound.data.code,
      ip: null, userAgent: null,
    });
    expect(await service.consumeProof({
      challengeId: bound.data.challengeId, purpose: "REAUTHENTICATE",
      identityId: "identity-1",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(await service.consumeProof({
      challengeId: bound.data.challengeId, purpose: "REAUTHENTICATE",
      identityId: "identity-1", sessionId: "session-1",
    })).toMatchObject({ ok: true });
    expect(await service.consumeProof({
      challengeId: bound.data.challengeId, purpose: "REAUTHENTICATE",
      identityId: "identity-1", sessionId: "session-1",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("refuses a challenge that was never verified", async () => {
    const { service } = await setup();
    const issued = await service.issue({
      ...issueInput, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    });
    if (!issued.ok) throw new Error("issue failed");
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });
});

describe("delivery sink", () => {
  it("is where a test reads the code, and a failed send is visible to the caller", async () => {
    const { sink, service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    await sink.delivery.send({
      to: issued.data.identifier, code: issued.data.code, purpose: "SIGN_UP",
    });
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]?.code).toBe(issued.data.code);
    sink.failNextSend();
    await expect(sink.delivery.send({
      to: "x@example.com", code: "123456", purpose: "SIGN_UP",
    })).rejects.toThrow();
  });

});

describe("cures from the first review (B1-B5)", () => {
  it("B1: a verified challenge cannot verify again and issues no second proof", async () => {
    const { service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    const first = await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    expect(first.ok).toBe(true);
    const second = await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    expect(second).toMatchObject({ ok: false, error: "OTP_EXPIRED" });
  });

  it("B1: concurrent verifies issue at most one proof", async () => {
    const { service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    const call = () => service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    const results = await Promise.all([call(), call()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("B2: a proof cannot spend a challenge bound to another purpose, identity or session", async () => {
    const { mem, service } = await setup();
    const issued = await service.issue({
      ...issueInput, purpose: "FORGET_PASSWORD",
      identityId: "identity-1", sessionId: "session-1",
    });
    if (!issued.ok) throw new Error("issue failed");
    await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    // Wrong purpose, wrong identity, wrong session, and omitting the
    // session on a session-bound challenge: all refused (#412).
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "SIGN_UP",
      identityId: "identity-1", sessionId: "session-1",
    })).toMatchObject({ ok: false });
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD", identityId: "identity-2",
      sessionId: "session-1",
    })).toMatchObject({ ok: false });
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD",
      identityId: "identity-1", sessionId: "session-2",
    })).toMatchObject({ ok: false });
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD", identityId: "identity-1",
    })).toMatchObject({ ok: false });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).toBeNull();
    // The matching binding still spends it, once.
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "FORGET_PASSWORD",
      identityId: "identity-1", sessionId: "session-1",
    })).toMatchObject({ ok: true });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).not.toBeNull();
  });

  it("B3: the send cap is per identifier and purpose, not shared across purposes", async () => {
    const { service, clock } = await setup();
    for (let i = 0; i < 5; i++) {
      clock.at = new Date(clock.at.getTime() + 61_000);
      await service.issue(issueInput); // SIGN_UP, at its cap after this loop
    }
    clock.at = new Date(clock.at.getTime() + 61_000);
    expect(await service.issue(issueInput)).toMatchObject({ ok: false, error: "OTP_RATE_LIMITED" });
    // A different purpose for the same identifier is a different counter.
    clock.at = new Date(clock.at.getTime() + 61_000);
    expect(await service.issue({ ...issueInput, purpose: "FORGET_PASSWORD" })).toMatchObject({ ok: true });
  });

  it("B4: a cooldown refusal does not burn either reservation", async () => {
    const { mem, service, clock } = await setup();
    await service.issue(issueInput);
    // Five resend clicks inside the cooldown, all refused.
    for (let i = 0; i < 5; i++) {
      expect(await service.issue(issueInput)).toMatchObject({ ok: false, error: "OTP_RESEND_TOO_SOON" });
    }
    // The hourly cap still has room for a real send after the cooldown.
    clock.at = new Date(clock.at.getTime() + 61_000);
    expect(await service.issue(issueInput)).toMatchObject({ ok: true });
    expect(mem.challenges.size).toBe(2);
  });

  it("B5: a failed send voids the challenge and records a failure, never a success", async () => {
    const { mem, service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    await service.failSend({
      challengeId: issued.data.challengeId, purpose: "SIGN_UP",
      identifier: issueInput.identifier, ip: issueInput.ip, userAgent: issueInput.userAgent,
    });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).not.toBeNull();
    const sent = mem.audit.filter((e) => e.eventType === "otp.sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.outcome).toBe("failure");
    // And the voided challenge cannot be verified with the code it never got.
    expect(await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    })).toMatchObject({ ok: false, error: "OTP_EXPIRED" });
  });
});
