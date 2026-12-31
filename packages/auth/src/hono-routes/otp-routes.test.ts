import { describe, expect, it } from "vitest";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "../otp/testing.js";
import { createOtpRoutes } from "./otp-routes.js";

const keys: OtpKeys = {
  otpSecret: "test-otp-secret", keyVersion: 1,
  proofSecret: "test-proof-secret", proofKid: "p1",
};

async function setup(options: { nodeEnv?: string } = {}) {
  const mem = createMemoryOtpStore();
  const sink = createMemoryDelivery();
  const clock = { at: new Date("2026-12-23T10:00:00Z") };
  const service = createOtpService({ store: mem.store, keys, now: () => clock.at });
  const pending: Array<() => Promise<void>> = [];
  const app = createOtpRoutes(service, {
    delivery: sink.delivery,
    scheduleAfterResponse: (task) => { pending.push(task); },
    ...options,
  });
  // The after-response queue: tests flush it explicitly, which is how a
  // deployment runs it once the response is on its way.
  const flush = async () => {
    while (pending.length) await pending.shift()!();
  };
  return { mem, sink, app, flush, clock };
}

const post = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("send-otp route (plan 4.4, ruling §2.3)", () => {
  it("answers 202 with the challenge and never the code, then delivers after the response", async () => {
    const { sink, app, flush } = await setup();
    const res = await app.request("/auth/send-otp", post({ identifier: "user@example.com" }));
    expect(res.status).toBe(202);
    const body = await res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["challengeId", "expiresAt", "resendAvailableAt"]);
    expect(body).not.toHaveProperty("code");
    // Nothing delivered until the after-response queue runs.
    expect(sink.sent).toHaveLength(0);
    await flush();
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]?.to).toBe("user@example.com");
    // The code that actually went out is nowhere in the response.
    expect(JSON.stringify(body)).not.toContain(sink.sent[0]!.code);
  });

  it("answers a concurrent second send with the cooldown, not a second code", async () => {
    // The cooldown is decided inside the store's transaction (plan 4.4), so
    // two sends that arrive together resolve the same way a sequential
    // second click does: one 202, one OTP_RESEND_TOO_SOON. Before the lock
    // both passed a read-then-create check, both answered 202, both
    // delivered, and the winner's code was dead on arrival because the
    // loser's insert had replaced its challenge.
    const { sink, app, flush } = await setup();
    const request = post({ identifier: "race@example.com" });
    const [first, second] = await Promise.all([
      app.request("/auth/send-otp", request),
      app.request("/auth/send-otp", request),
    ]);

    expect([first.status, second.status].sort()).toEqual([202, 429]);
    const loser = first.status === 429 ? first : second;
    expect(((await loser.json()) as { error: string }).error).toBe("OTP_RESEND_TOO_SOON");

    // One code leaves, and it belongs to the winner: a second delivery would
    // hand out a code whose challenge no longer exists.
    await flush();
    expect(sink.sent).toHaveLength(1);
  });

  it("answers identically for a known and an unknown identifier", async () => {
    const { app } = await setup();
    const known = await app.request("/auth/send-otp", post({ identifier: "user@example.com" }));
    const unknown = await app.request("/auth/send-otp", post({ identifier: "nobody@example.com" }));
    expect(known.status).toBe(unknown.status);
    const a = await known.json() as Record<string, unknown>;
    const b = await unknown.json() as Record<string, unknown>;
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    // Same shape and same status: nothing distinguishes an unknown
    // identifier, because the service never looks an account up.
  });

  it("voids the challenge and records a failure when delivery throws", async () => {
    const { mem, sink, app, flush } = await setup();
    const res = await app.request("/auth/send-otp", post({ identifier: "user@example.com" }));
    const { challengeId } = await res.json() as { challengeId: string };
    sink.failNextSend();
    await flush();
    expect(mem.challenges.get(challengeId)?.consumedAt).not.toBeNull();
    const sent = mem.audit.filter((e) => e.eventType === "otp.sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.outcome).toBe("failure");
  });

  it("refuses a validation failure with the shared 422 shape", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/send-otp", post({ identifier: "" }));
    expect(res.status).toBe(422);
    // The exact shared shape from ./hono.ts and apiValidationErrorSchema,
    // not a lookalike: success/type/code/message/errors[path,code,message].
    const body = await res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["code", "errors", "message", "success", "type"]);
    expect(body).toMatchObject({ success: false, type: "validation", code: "VALIDATION_ERROR" });
    const errors = body.errors as Array<Record<string, unknown>>;
    expect(Array.isArray(errors)).toBe(true);
    expect(Array.isArray(errors[0]?.path)).toBe(true);
  });
});

describe("verify-otp route", () => {
  it("verifies the code from the delivery sink and returns a proof", async () => {
    const { sink, app, flush } = await setup();
    const sent = await app.request("/auth/send-otp", post({ identifier: "user@example.com" }));
    const { challengeId } = await sent.json() as { challengeId: string };
    await flush();
    const code = sink.sent[0]!.code;
    const res = await app.request("/auth/verify-otp", post({ challengeId, code }));
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["expiresAt", "verificationToken"]);
  });

  it("refuses a wrong code with 400 and an unknown challenge with 400", async () => {
    const { app, flush, sink } = await setup();
    const sent = await app.request("/auth/send-otp", post({ identifier: "user@example.com" }));
    const { challengeId } = await sent.json() as { challengeId: string };
    await flush();
    const wrong = sink.sent[0]!.code === "000000" ? "111111" : "000000";
    expect((await app.request("/auth/verify-otp", post({ challengeId, code: wrong }))).status).toBe(400);
    expect((await app.request("/auth/verify-otp", post({ challengeId: "nope", code: wrong }))).status).toBe(400);
  });
});

describe("client address (books #1685, shared with the sign-in routes)", () => {
  it("in production ignores x-forwarded-for and uses cf-connecting-ip", async () => {
    const { app, flush, mem } = await setup({ nodeEnv: "production" });
    await app.request("/auth/send-otp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.1",
        "cf-connecting-ip": "203.0.113.9",
      },
      body: JSON.stringify({ identifier: "user@example.com" }),
    });
    await flush();
    // The audit row carries the address the counter used; it must be the
    // platform header, never the client-written one.
    expect(mem.audit[0]?.ipAddress).toBe("203.0.113.9");
  });

  it("in production a rotating x-forwarded-for cannot rotate the IP cap", async () => {
    const { app, flush, mem } = await setup({ nodeEnv: "production" });
    for (let i = 0; i < 3; i++) {
      await app.request("/auth/send-otp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `198.51.100.${i + 1}`,
        },
        body: JSON.stringify({ identifier: `user${i}@example.com` }),
      });
    }
    await flush();
    // No trusted header in production means the fail-closed sentinel, the
    // same address for all three, so the cap counts them together.
    expect(new Set(mem.audit.map((e) => e.ipAddress))).toEqual(
      new Set(["0.0.0.0"]),
    );
  });

  it("rejects a non-literal cf-connecting-ip the same way", async () => {
    const { app, flush, mem } = await setup({ nodeEnv: "production" });
    await app.request("/auth/send-otp", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "not-an-ip" },
      body: JSON.stringify({ identifier: "user@example.com" }),
    });
    await flush();
    expect(mem.audit[0]?.ipAddress).toBe("0.0.0.0");
  });
});
