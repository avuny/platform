import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Decision 2's Worker lifecycle, exercised through the real entry:
// OTP delivery scheduled after the response and completing through
// `ctx.waitUntil`, an observable failure that neither crashes the
// response nor leaks the code or the recipient into the log, and the
// per-invocation pool disposed only after the background work settles.
//
// It runs only when DATABASE_URL points at a migrated database - the
// Postgres job migrates the real schema and then runs this package's
// suite. Without a database it skips, so a checkout with no Postgres
// stays green.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

// Ordering markers, so "disposed after the background work settled"
// is an assertion rather than an assumption.
const events: string[] = [];
const sends: Array<{ to: string; code: string }> = [];
const emitted: string[] = [];
let stdoutSpy: { mockRestore: () => void } | undefined;
let failNextSend = false;
// Lets the test hold the send open, so "the pool closed only after the
// background work settled" is observable rather than a race that happens to
// pass.
let gate: { promise: Promise<void>; release: () => void } | null = null;

vi.mock("@avuny/messaging", async (importOriginal) => {
  const real = await importOriginal<typeof import("@avuny/messaging")>();
  return {
    ...real,
    resolveMessageSender: (options: Parameters<typeof real.resolveMessageSender>[0]) => {
      const inner = real.resolveMessageSender(options);
      return {
        ...inner,
        sendOtp: async (message: { to: string; code: string }) => {
          events.push("send:start");
          sends.push({ to: message.to, code: message.code });
          try {
            if (gate) await gate.promise;
            if (failNextSend) {
              throw new Error(
                `provider rejected delivery to ${message.to} for code ${message.code} with Bearer sk_live_do_not_log`,
              );
            }
            return await inner.sendOtp(message as never);
          } finally {
            events.push("send:end");
          }
        },
      };
    },
  };
});

vi.mock("@avuny/logger", async (importOriginal) => {
  const real = await importOriginal<typeof import("@avuny/logger")>();
  return {
    ...real,
    // The real logger, deliberately: the point of the failure test is what
    // it EMITS, and its redaction is the behaviour under test. Levels are
    // raised so the line is actually written.
    createLogger: (options: Parameters<typeof real.createLogger>[0]) =>
      real.createLogger({ ...options, level: "info" }),
  };
});

const workerModule = await import("./index.js");
const worker = workerModule.default;
const { createTrackedExecutionContext } = workerModule;

// Per-run fixture namespace: persisted OTP challenges survive between
// suite runs against the same database, and fixed identifiers hit the
// resend cooldown (429) on a re-run.
const runSuffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const baseEnv = {
  APP_ENV: "test",
  ACCESS_TOKEN_SECRET: "worker-lifecycle-access-token-secret",
  ACCESS_TOKEN_KID: "k1",
  IDENTIFIER_HMAC_SECRET: "worker-lifecycle-identifier-hmac-secret",
  KEY_VERSION: "1",
  OTP_SECRET: "worker-lifecycle-otp-secret-value-32",
  PROOF_SECRET: "worker-lifecycle-proof-secret-value-32",
  PROOF_KID: "p1",
  ALLOWED_ORIGINS: "http://localhost:5173",
  MESSAGE_SENDER_MODE: "capture",
  LOG_LEVEL: "silent",
} as const;

const env = () => ({ ...baseEnv, DATABASE_URL: url as string });

const sendOtpRequest = (identifier: string) =>
  new Request("http://erp.local/auth/send-otp", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:5173" },
    body: JSON.stringify({ identifier }),
  });

describe("createTrackedExecutionContext", () => {
  it("logs a raw waitUntil rejection once and forwards the caught promise", async () => {
    const forwarded: Promise<unknown>[] = [];
    const errors: unknown[] = [];
    const logger = {
      error: (fields: unknown, message: string) => {
        errors.push([fields, message]);
      },
    };
    const { ctx, pending } = createTrackedExecutionContext(
      {
        waitUntil(promise) {
          forwarded.push(promise);
        },
      },
      logger as never,
    );
    ctx.waitUntil(Promise.reject(new Error("audit write failed")));
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]).toBe(pending[0]);
    await expect(pending[0]).resolves.toBeUndefined();
    expect(errors).toEqual([
      [{ err: "audit write failed" }, "Worker background task failed"],
    ]);
  });

  it("does not log a task that settles", async () => {
    const errors: unknown[] = [];
    const { ctx, pending } = createTrackedExecutionContext(
      { waitUntil: () => {} },
      {
        error: (fields: unknown, message: string) => {
          errors.push([fields, message]);
        },
      } as never,
    );
    ctx.waitUntil(Promise.resolve());
    await pending[0];
    expect(errors).toEqual([]);
  });
});

withDatabase("Worker entry lifecycle against the migrated schema", () => {
  let endSpy: ReturnType<typeof vi.spyOn>;
  const endedPools: Pool[] = [];

  // The spy calls through to the real `Pool.end`: assertions are on the
  // pool the request actually built (`ended`, `totalCount`), so a no-op
  // `close()` turns this suite red instead of passing on a marker.
  const installEndSpy = () => {
    const realEnd = Pool.prototype.end;
    endSpy = vi.spyOn(Pool.prototype, "end").mockImplementation(async function (
      this: Pool,
    ) {
      events.push("pool:end");
      endedPools.push(this);
      await (realEnd as (this: Pool) => Promise<void>).call(this);
    });
  };

  beforeAll(() => {
    installEndSpy();
  });

  afterAll(() => {
    endSpy.mockRestore();
  });

  beforeEach(() => {
    endedPools.length = 0;
    events.length = 0;
    sends.length = 0;
    emitted.length = 0;
    failNextSend = false;
    gate = null;
    stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation(((
      chunk: string | Uint8Array,
    ) => {
      emitted.push(String(chunk));
      return true;
    }) as unknown as typeof process.stdout.write);
  });

  afterEach(() => {
    stdoutSpy?.mockRestore();
    vi.restoreAllMocks();
    installEndSpy();
  });

  const runRequest = async (identifier: string) => {
    const scheduled: Promise<unknown>[] = [];
    const ctx = {
      waitUntil(promise: Promise<unknown>) {
        events.push("waitUntil");
        scheduled.push(promise);
      },
    };
    const response = await worker.fetch(sendOtpRequest(identifier), env(), ctx as never);
    return { response, scheduled };
  };

  it("does not dispose the pool until the background send settles", async () => {
    let release: () => void = () => {};
    gate = {
      promise: new Promise<void>((resolve) => {
        release = resolve;
      }),
      release: () => release(),
    };

    const identifier = `lifecycle-complete-${runSuffix}@example.com`;
    const { response, scheduled } = await runRequest(identifier);
    expect(response.status).toBe(202);
    // The entry schedules the delivery task and the disposal task.
    expect(scheduled.length).toBeGreaterThanOrEqual(2);

    const disposal = scheduled[scheduled.length - 1] as Promise<unknown>;
    let disposalSettled = false;
    void disposal.then(() => {
      disposalSettled = true;
    });

    // Let every microtask that could settle it run: the send is still held
    // open, so the disposal promise must not have settled.
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(disposalSettled).toBe(false);
    expect(events).not.toContain("pool:end");

    gate.release();
    await disposal;

    expect(disposalSettled).toBe(true);
    expect(sends).toHaveLength(1);
    expect(sends[0]?.to).toBe(identifier);
    expect(sends[0]?.code).toMatch(/^\d{6}$/);
    // Disposed exactly once, and only after the send finished.
    expect(events.filter((event) => event === "pool:end")).toHaveLength(1);
    expect(events.lastIndexOf("send:end")).toBeLessThan(events.indexOf("pool:end"));
    // The real pool the request built actually ended and released its
    // connections, not merely a stubbed marker.
    expect(endedPools).toHaveLength(1);
    expect((endedPools[0] as unknown as { ended: boolean }).ended).toBe(true);
    expect(endedPools[0]?.totalCount).toBe(0);
  });

  it("keeps the response successful when the send fails, logs it once, and leaks neither the code nor the recipient", async () => {
    failNextSend = true;
    const identifier = `lifecycle-failure-${runSuffix}@example.com`;
    const { response, scheduled } = await runRequest(identifier);

    expect(response.status).toBe(202);
    await Promise.allSettled(scheduled);

    expect(sends).toHaveLength(1);
    const code = sends[0]?.code as string;

    const lines = emitted.join("");
    const failureLines = lines
      .split("\n")
      .filter((line) => line.includes("OTP delivery failed") || line.includes("OTP post-response task failed"));
    expect(failureLines).toHaveLength(1);

    // What the logger EMITS, not what it was handed: the raw error carries
    // the recipient, the code and a bearer token, and none of them may reach
    // the log line.
    // Positive half: the scrub actually ran on that payload, so the
    // absences below are the logger redacting rather than the payload never
    // having carried anything.
    expect(failureLines.join("\n")).toContain("[redacted]");
    expect(lines).not.toContain(identifier);
    expect(lines).not.toContain(code);
    expect(lines).not.toContain("sk_live_do_not_log");

    // Disposal still happened after the failed background work settled.
    expect(events.indexOf("send:end")).toBeLessThan(events.indexOf("pool:end"));
  });
});
