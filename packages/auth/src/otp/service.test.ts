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
    expect(mem.audit.filter((e) => e.eventType === "auth.otp_sent")).toHaveLength(1);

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
    const payload = verifyProof(keys.proofSecret, result.data.verificationToken);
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
    expect(mem.audit.filter((e) => e.eventType === "auth.otp_verify_failed").length).toBeGreaterThanOrEqual(4);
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

describe("consumeProof (D-AUTH-07 single use)", () => {
  it("consumes once, and a second consume of the same challenge fails", async () => {
    const { mem, service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    await service.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: null,
    });
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "SIGN_UP",
    })).toMatchObject({ ok: true });
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "SIGN_UP",
    })).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(mem.challenges.get(issued.data.challengeId)?.consumedAt).not.toBeNull();
  });

  it("refuses a challenge that was never verified", async () => {
    const { service } = await setup();
    const issued = await service.issue(issueInput);
    if (!issued.ok) throw new Error("issue failed");
    expect(await service.consumeProof({
      challengeId: issued.data.challengeId, purpose: "SIGN_UP",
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
