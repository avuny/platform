import { describe, expect, it, vi } from "vitest";
import {
  createJobRegistry,
  defineJob,
  type DispatcherMetrics,
  type SqlExecutor,
} from "@avuny/jobs";
import {
  createErpDispatcher,
  DISPATCHER_CRON,
  DISPATCHER_INVOKE_PATH,
  DISPATCHER_INVOKE_SECRET_HEADER,
} from "./dispatcher-composition.js";

// Unit proof for the 11C0 composition guards (#140 decision 7): the
// invoke endpoint is fail-closed (unset secret = endpoint absent,
// mismatched secret = 401, dispatcher never runs unauthenticated),
// the cron entry ignores crons it does not own and propagates pass
// failures, and the real wiring runs the dispatcher core against the
// supplied executor. Claim/lease behaviour itself is proven against
// real Postgres in @avuny/jobs; the spike measurements are in the PR.

const metrics: DispatcherMetrics = {
  scheduledEnqueued: 0,
  scheduledDuplicates: 0,
  leasesReclaimed: 0,
  claimed: 0,
  succeeded: 0,
  retried: 0,
  dead: 0,
  unknownType: 0,
  relay: null,
};

const executor: SqlExecutor = {
  async query() {
    return { rows: [] };
  },
};

const invokeRequest = (secret?: string, method = "POST") =>
  new Request(`https://erp.example.com${DISPATCHER_INVOKE_PATH}`, {
    method,
    headers: secret
      ? { [DISPATCHER_INVOKE_SECRET_HEADER]: secret }
      : undefined,
  });

describe("dispatcher invoke endpoint (fail-closed)", () => {
  it("is absent when no secret is configured, whatever is presented", async () => {
    let runs = 0;
    const dispatcher = createErpDispatcher({
      executor,
      runOnceOverride: async () => {
        runs += 1;
        return metrics;
      },
    });
    expect((await dispatcher.invoke(invokeRequest())).status).toBe(404);
    expect(
      (await dispatcher.invoke(invokeRequest("anything-at-all"))).status,
    ).toBe(404);
    expect(runs).toBe(0);
  });

  it("refuses missing and mismatched secrets without running", async () => {
    let runs = 0;
    const dispatcher = createErpDispatcher({
      executor,
      invokeSecret: "correct-secret-value-0123456789",
      runOnceOverride: async () => {
        runs += 1;
        return metrics;
      },
    });
    expect((await dispatcher.invoke(invokeRequest())).status).toBe(401);
    expect(
      (await dispatcher.invoke(invokeRequest("wrong-secret-value-012345678"))).status,
    ).toBe(401);
    expect(
      (await dispatcher.invoke(invokeRequest("correct-secret-value-0123456789", "GET"))).status,
    ).toBe(405);
    expect(runs).toBe(0);
  });

  it("runs one pass and returns metrics for the correct secret", async () => {
    let runs = 0;
    const dispatcher = createErpDispatcher({
      executor,
      invokeSecret: "correct-secret-value-0123456789",
      runOnceOverride: async () => {
        runs += 1;
        return { ...metrics, claimed: 3, succeeded: 3 };
      },
    });
    const response = await dispatcher.invoke(
      invokeRequest("correct-secret-value-0123456789"),
    );
    expect(response.status).toBe(200);
    expect(runs).toBe(1);
    const body = (await response.json()) as {
      ok: boolean;
      metrics: DispatcherMetrics;
    };
    expect(body.ok).toBe(true);
    expect(body.metrics.claimed).toBe(3);
  });

  it("returns 500 without detail when the pass throws", async () => {
    const dispatcher = createErpDispatcher({
      executor,
      invokeSecret: "correct-secret-value-0123456789",
      runOnceOverride: async () => {
        throw new Error("database unavailable at 10.0.0.1");
      },
    });
    const response = await dispatcher.invoke(
      invokeRequest("correct-secret-value-0123456789"),
    );
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("10.0.0.1");
  });
});

describe("dispatcher cron entry", () => {
  it("ignores crons it does not own", async () => {
    let runs = 0;
    const dispatcher = createErpDispatcher({
      executor,
      runOnceOverride: async () => {
        runs += 1;
        return metrics;
      },
    });
    expect(await dispatcher.scheduled({ cron: "13 4 * * *" })).toBe(false);
    expect(runs).toBe(0);
  });

  it("runs the pass on the minute cron", async () => {
    let runs = 0;
    const dispatcher = createErpDispatcher({
      executor,
      runOnceOverride: async () => {
        runs += 1;
        return metrics;
      },
    });
    expect(DISPATCHER_CRON).toBe("* * * * *");
    expect(await dispatcher.scheduled({ cron: DISPATCHER_CRON })).toBe(true);
    expect(runs).toBe(1);
  });

  it("propagates a failed pass so the Workers outcome is a failure", async () => {
    const dispatcher = createErpDispatcher({
      executor,
      runOnceOverride: async () => {
        throw new Error("database unavailable");
      },
    });
    await expect(
      dispatcher.scheduled({ cron: DISPATCHER_CRON }),
    ).rejects.toThrow("database unavailable");
  });
});

describe("dispatcher wiring on the supplied executor", () => {
  it("reclaims then claims batch 20 under a 60s lease", async () => {
    const calls: { text: string; params: readonly unknown[] }[] = [];
    const recording: SqlExecutor = {
      async query(text, params = []) {
        calls.push({ text, params });
        return { rows: [] };
      },
    };
    const dispatcher = createErpDispatcher({
      executor: recording,
      workerId: "worker-test",
    });
    const result = await dispatcher.runOnce(
      new Date("2026-12-27T18:00:00Z"),
    );
    expect(result.claimed).toBe(0);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.text).toContain("lease_expires_at <=");
    expect(calls[1]?.text).toContain("for update skip locked");
    // workerId, now, leaseSeconds=60, batchSize=20 (decision 3).
    expect(calls[1]?.params[0]).toBe("worker-test");
    expect(calls[1]?.params[2]).toBe(60);
    expect(calls[1]?.params[3]).toBe(20);
  });

  // Mutation pin for the dual-record cure (#267): heartbeat failures
  // must reach logger.error through createErpDispatcher's
  // onHeartbeatError wiring. Deleting that wiring goes red here —
  // the core callback alone does not prove the shipped composition.
  it("logs heartbeat failures via onHeartbeatError wiring, no payload", async () => {
    vi.useFakeTimers();
    try {
      const now = new Date("2026-12-27T18:00:00Z");
      const row = {
        id: "01900000-0000-7000-8000-000000000001",
        type: "purge.jobs",
        payload: { period: "2026-12-27", secret: "do-not-log-this" },
        payload_version: 1,
        status: "running",
        run_at: now,
        attempts: 1,
        max_attempts: 5,
        idempotency_key: "scheduled:purge.jobs:2026-12-27",
        lease_owner: "worker-test",
        lease_expires_at: new Date(now.getTime() + 60_000),
        fencing_token: 1,
        last_error: null,
        created_at: now,
        updated_at: now,
        completed_at: null,
      };
      const failingHeartbeat: SqlExecutor = {
        async query(text) {
          if (text.includes("lease_expires_at <=")) return { rows: [] };
          if (text.includes("for update skip locked"))
            return { rows: [row] as never[] };
          if (text.includes("returning id"))
            throw new Error("connection reset");
          return { rows: [{ ...row, status: "succeeded" }] as never[] };
        },
      };
      let releaseHandler!: () => void;
      const definition = defineJob({
        type: "purge.jobs",
        payloadVersion: 1,
        retryClass: "internal",
        timeoutMs: 120_000,
        parsePayload: (payload) => payload as { period: string },
        handler: () =>
          new Promise<void>((resolve) => {
            releaseHandler = resolve;
          }),
      });
      const errors: { fields: Record<string, unknown>; message: string }[] =
        [];
      const dispatcher = createErpDispatcher({
        executor: failingHeartbeat,
        registry: createJobRegistry([definition]),
        workerId: "worker-test",
        logger: {
          info: () => {},
          error: (fields, message) => errors.push({ fields, message }),
        },
      });
      const pass = dispatcher.runOnce(now);
      // Let reclaim/claim/handler start, then fire the 20s heartbeat.
      await vi.advanceTimersByTimeAsync(20_000);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.fields).toMatchObject({
        event: "jobs.dispatcher.heartbeat.failed",
        jobId: row.id,
        jobType: "purge.jobs",
        error: "connection reset",
      });
      expect(JSON.stringify(errors)).not.toContain("do-not-log-this");
      releaseHandler();
      const result = await pass;
      expect(result.succeeded).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
