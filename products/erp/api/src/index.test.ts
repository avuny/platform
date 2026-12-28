import { describe, expect, it } from "vitest";
import { createWorkerApp } from "./index.js";
import { EnvValidationError } from "./env.js";

// Worker entry probe (#162 slice 7B): the composition root refuses
// bad env before wiring anything, and a valid env builds an app
// whose health route answers and whose docs stay gated off by
// default. No database is touched: the pg Pool connects lazily and
// /health does not query it.
const validEnv = {
  APP_ENV: "test",
  DATABASE_URL: "postgres://app:secret@localhost:5432/erp",
  ACCESS_TOKEN_SECRET: "test-access-token-secret-0123456789abcde",
  ACCESS_TOKEN_KID: "test-access-1",
  IDENTIFIER_HMAC_SECRET: "test-identifier-hmac-secret-0123456789a",
  KEY_VERSION: "1",
  OTP_SECRET: "test-otp-secret-0123456789abcdefghijklmno",
  PROOF_SECRET: "test-proof-secret-0123456789abcdefghijkl",
  PROOF_KID: "test-proof-1",
  ALLOWED_ORIGINS: "https://erp.example.com",
  MESSAGE_SENDER_MODE: "capture",
  LOG_LEVEL: "silent",
};

describe("Worker entry (createWorkerApp)", () => {
  it("refuses to build on invalid env, naming variables", () => {
    expect(() => createWorkerApp({ APP_ENV: "production" })).toThrow(
      EnvValidationError,
    );
    expect(() => createWorkerApp({ APP_ENV: "production" })).toThrow(
      /DATABASE_URL/,
    );
  });

  it("builds the app: health answers, docs gated off by default", async () => {
    const { app } = createWorkerApp(validEnv);
    const health = await app.request("/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
    expect((await app.request("/openapi.json")).status).toBe(404);
    expect((await app.request("/docs")).status).toBe(404);
  });

  it("mounts OTP/sign-up routes (no sign-in-only entry)", async () => {
    const { app } = createWorkerApp({ ...validEnv, DOCS_ENABLED: "true" });
    const doc = await app.request("/openapi.json");
    expect(doc.status).toBe(200);
    const body = (await doc.json()) as { paths: Record<string, unknown> };
    expect(Object.keys(body.paths)).toContain("/auth/send-otp");
    expect(Object.keys(body.paths)).toContain("/auth/sign-up");
  });
});

// #310: the composition root passes a logger today, and this case
// pins that wiring at the real entry. The bite is the factory case in
// app.test.ts - this one proves the deployed root keeps the guarantee.
describe("Worker entry request id (#310)", () => {
  it("responses from the real composition root carry a request id", async () => {
    const { app } = createWorkerApp(validEnv);
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
});
