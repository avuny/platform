import { createServer, type Server } from "node:http";
import { afterAll, describe, expect, it } from "vitest";
import {
  buildE2eEnv,
  createNodeFetchHandler,
  E2E_API_PORT,
  resolveE2ePort,
  startE2eServer,
} from "./e2e-server.js";

// E2E entry proof (#83 B3, lane #50): the env contract is
// fail-closed (test database only, forced test/capture, generated
// secrets), the node:http adapter preserves status, body and
// Set-Cookie multiplicity, and the real composition boots behind
// it with /health answering. No database is touched: the pg Pool
// connects lazily and /health does not query it. The persisted
// Playwright tier against a real database is the CI-venue leg
// (TEST_DATABASE_URL + ERP_API_E2E_COMMAND), not this suite.
const TEST_DB = "postgres://avuny:avuny@localhost:5432/avuny_e2e";

describe("buildE2eEnv", () => {
  it("refuses without TEST_DATABASE_URL", () => {
    expect(() => buildE2eEnv({})).toThrow(/TEST_DATABASE_URL is required/);
  });

  it("derives DATABASE_URL from TEST_DATABASE_URL and ignores DATABASE_URL", () => {
    const env = buildE2eEnv({
      TEST_DATABASE_URL: TEST_DB,
      DATABASE_URL: "postgres://real:real@db.example.com:5432/prod",
    });
    expect(env.DATABASE_URL).toBe(TEST_DB);
    expect(env.APP_ENV).toBe("test");
    expect(env.MESSAGE_SENDER_MODE).toBe("capture");
    expect(env.ALLOWED_ORIGINS).toBe("http://localhost:4173");
    expect(env.ACCESS_TOKEN_KID).toBe("e2e-access-1");
    expect(env.PROOF_KID).toBe("e2e-proof-1");
    expect(env.KEY_VERSION).toBe("1");
  });

  it("refuses a non-test APP_ENV or non-capture sender mode", () => {
    expect(() =>
      buildE2eEnv({ TEST_DATABASE_URL: TEST_DB, APP_ENV: "production" }),
    ).toThrow(/APP_ENV must be unset or "test"/);
    expect(() =>
      buildE2eEnv({
        TEST_DATABASE_URL: TEST_DB,
        MESSAGE_SENDER_MODE: "live",
      }),
    ).toThrow(/MESSAGE_SENDER_MODE must be unset or "capture"/);
  });

  it("generates four distinct >=32-char purpose secrets per boot", () => {
    let counter = 0;
    const env = buildE2eEnv({ TEST_DATABASE_URL: TEST_DB }, () =>
      `generated-secret-${++counter}`.padEnd(40, "x"),
    );
    const secrets = [
      env.ACCESS_TOKEN_SECRET,
      env.IDENTIFIER_HMAC_SECRET,
      env.OTP_SECRET,
      env.PROOF_SECRET,
    ];
    expect(new Set(secrets).size).toBe(4);
    for (const secret of secrets) {
      expect(secret.length).toBeGreaterThanOrEqual(32);
    }
  });

  it("ignores inherited purpose secrets: all four are generated fresh", () => {
    const inherited = {
      ACCESS_TOKEN_SECRET: "inherited-access-secret-0123456789abcdef",
      IDENTIFIER_HMAC_SECRET: "inherited-identifier-secret-0123456789ab",
      OTP_SECRET: "inherited-otp-secret-0123456789abcdef012",
      PROOF_SECRET: "inherited-proof-secret-0123456789abcdef0",
    };
    let counter = 0;
    const env = buildE2eEnv(
      { TEST_DATABASE_URL: TEST_DB, ...inherited },
      () => `generated-secret-${++counter}`.padEnd(40, "x"),
    );
    for (const [name, value] of Object.entries(inherited)) {
      expect(env[name]).not.toBe(value);
      expect(env[name]).not.toContain(value);
    }
    expect(counter).toBe(4);
  });

  it("respects provided origins and outbox path", () => {
    const env = buildE2eEnv({
      TEST_DATABASE_URL: TEST_DB,
      ALLOWED_ORIGINS: "http://localhost:4173,http://127.0.0.1:4173",
      MESSAGE_OUTBOX_FILE: "/tmp/custom-outbox.jsonl",
    });
    expect(env.ALLOWED_ORIGINS).toBe(
      "http://localhost:4173,http://127.0.0.1:4173",
    );
    expect(env.MESSAGE_OUTBOX_FILE).toBe("/tmp/custom-outbox.jsonl");
  });

  it("refuses a non-local TEST_DATABASE_URL host, even with a test name or TEST_DB_ALLOW_REMOTE", () => {
    expect(() =>
      buildE2eEnv({
        TEST_DATABASE_URL:
          "postgres://avuny:avuny@db.example.com:5432/avuny_e2e",
      }),
    ).toThrow(/not a local test database host/);
    expect(() =>
      buildE2eEnv({
        TEST_DATABASE_URL:
          "postgres://avuny:avuny@db.example.com:5432/avuny_e2e",
        TEST_DB_ALLOW_REMOTE: "1",
      }),
    ).toThrow(/not a local test database host/);
  });

  it("refuses production-looking database names on a local host", () => {
    for (const dbName of ["avuny", "avuny_production", "avuny_ci", "latest"]) {
      expect(() =>
        buildE2eEnv({
          TEST_DATABASE_URL: `postgres://avuny:avuny@localhost:5432/${dbName}`,
        }),
      ).toThrow(/must contain a "test" or "e2e" segment/);
    }
  });

  it("refuses an unparseable TEST_DATABASE_URL", () => {
    expect(() => buildE2eEnv({ TEST_DATABASE_URL: "not-a-url" })).toThrow(
      /TEST_DATABASE_URL is not a valid URL/,
    );
  });

  it("accepts loopback hosts with test/e2e database names", () => {
    for (const url of [
      "postgres://avuny:avuny@127.0.0.1:5432/avuny_e2e",
      "postgres://avuny:avuny@[::1]:5432/avuny_test",
      "postgres://avuny:avuny@localhost:5432/test_avuny",
    ]) {
      expect(buildE2eEnv({ TEST_DATABASE_URL: url }).DATABASE_URL).toBe(url);
    }
  });

  it("defaults the outbox to the erp/web persisted-tier path", () => {
    const env = buildE2eEnv({ TEST_DATABASE_URL: TEST_DB });
    expect(env.MESSAGE_OUTBOX_FILE).toMatch(
      /web[/\\]\.e2e[/\\]outbox\.jsonl$/,
    );
  });
});

describe("resolveE2ePort", () => {
  it("defaults to the persisted-tier apiPort and validates overrides", () => {
    expect(resolveE2ePort({})).toBe(E2E_API_PORT);
    expect(E2E_API_PORT).toBe(4100);
    expect(resolveE2ePort({ ERP_API_E2E_PORT: "0" })).toBe(0);
    expect(() => resolveE2ePort({ ERP_API_E2E_PORT: "nope" })).toThrow(
      /ERP_API_E2E_PORT/,
    );
    expect(() => resolveE2ePort({ ERP_API_E2E_PORT: "70000" })).toThrow(
      /ERP_API_E2E_PORT/,
    );
  });
});

describe("createNodeFetchHandler", () => {
  let server: Server | undefined;
  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });

  it("forwards method, headers and body; preserves Set-Cookie multiplicity", async () => {
    server = createServer(
      createNodeFetchHandler(async (request) => {
        const body = await request.text();
        const headers = new Headers({ "content-type": "application/json" });
        headers.append(
          "set-cookie",
          "refresh_token=abc; HttpOnly; Path=/auth",
        );
        headers.append("set-cookie", "other=1; Path=/");
        return new Response(
          JSON.stringify({
            method: request.method,
            authorization: request.headers.get("authorization"),
            body,
          }),
          { status: 201, headers },
        );
      }),
    );
    await new Promise<void>((resolve) => server?.listen(0, resolve));
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : 0;

    const res = await fetch(`http://localhost:${port}/auth/sign-in`, {
      method: "POST",
      headers: {
        authorization: "Bearer token-1",
        "content-type": "application/json",
      },
      body: JSON.stringify({ identifier: "e2e@example.test" }),
    });
    expect(res.status).toBe(201);
    expect(res.headers.getSetCookie()).toEqual([
      "refresh_token=abc; HttpOnly; Path=/auth",
      "other=1; Path=/",
    ]);
    expect(await res.json()).toEqual({
      method: "POST",
      authorization: "Bearer token-1",
      body: JSON.stringify({ identifier: "e2e@example.test" }),
    });
  });
});

describe("startE2eServer", () => {
  let server: Server | undefined;
  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });

  it("boots the real composition: /health answers, docs stay gated", async () => {
    server = await startE2eServer({
      TEST_DATABASE_URL: TEST_DB,
      ERP_API_E2E_PORT: "0",
      MESSAGE_OUTBOX_FILE: "/tmp/e2e-server-test-outbox.jsonl",
      LOG_LEVEL: "silent",
    });
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : 0;

    const health = await fetch(`http://localhost:${port}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
    expect(health.headers.get("x-request-id")).toBeTruthy();

    const docs = await fetch(`http://localhost:${port}/openapi.json`);
    expect(docs.status).toBe(404);
  });
});
