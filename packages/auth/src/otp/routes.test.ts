import { describe, expect, it } from "vitest";
import { createOtpService, type OtpKeys } from "./service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "./testing.js";
import { createOtpRoutes } from "./routes.js";

const keys: OtpKeys = {
  otpSecret: "test-otp-secret", keyVersion: 1,
  proofSecret: "test-proof-secret", proofKid: "p1",
};

async function setup() {
  const mem = createMemoryOtpStore();
  const sink = createMemoryDelivery();
  const clock = { at: new Date("2026-12-23T10:00:00Z") };
  const service = createOtpService({ store: mem.store, keys, now: () => clock.at });
  const pending: Array<() => Promise<void>> = [];
  const app = createOtpRoutes(service, {
    delivery: sink.delivery,
    scheduleAfterResponse: (task) => { pending.push(task); },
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
    // Books @avuny/hono validation shape, same as the sign-in routes.
    expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR", type: "validation" });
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
