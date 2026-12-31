// #304 (parent #136 section 6): an auth audit row carries the request
// id requestLogger validated and published on `c.var.requestId` - never
// the raw client header, which requestLogger replaces when it is
// absent, oversized or carries unsafe characters. The response header
// and the audit row are two records of one request, so they must name
// the same id; this test pins both to the same value.
import { requestLogger } from "@avuny/hono";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "../otp/testing.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";
import { createAuthRoutes } from "./index.js";
import { createOtpRoutes } from "./otp-routes.js";

// requestLogger's generated shape: UUIDv7 (RFC 9562) - version nibble 7,
// variant 10xx.
const GENERATED_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VALID_ID = "req-abc.123_XYZ";
const OVERSIZED_ID = "a".repeat(65);
const UNSAFE_ID = "req 123/../etc";

const authKeys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};
const otpKeys: OtpKeys = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
};

/**
 * A composition root's shape: requestLogger registered first on the app
 * that owns the routes. `mount: false` is the host that forgot it, which
 * is the one case where no validated id exists.
 */
function host(
  routes: ReturnType<typeof createAuthRoutes> | ReturnType<typeof createOtpRoutes>,
  mount: boolean,
) {
  const app = new Hono();
  if (mount) app.use("*", requestLogger());
  app.route("/", routes);
  return app;
}

async function signInApp(mount: boolean) {
  const mem = createMemoryAuthStore();
  const passwordHash = await hashPassword("correct-horse-9");
  mem.seedIdentity({
    identifier: {
      type: "email",
      valueNormalised: "user@example.com",
      isPrimary: true,
      verifiedAt: new Date(),
    },
    passwordHash,
  });
  const service = createAuthService({ store: mem.store, keys: authKeys });
  const app = host(createAuthRoutes(service, { allowAnyOrigin: true }), mount);
  return { mem, app };
}

function sendOtpApp(mount: boolean) {
  const mem = createMemoryOtpStore();
  const sink = createMemoryDelivery();
  const service = createOtpService({ store: mem.store, keys: otpKeys });
  const pending: Array<() => Promise<void>> = [];
  const routes = createOtpRoutes(service, {
    delivery: sink.delivery,
    scheduleAfterResponse: (task) => {
      pending.push(task);
    },
  });
  // The send path audits inside the after-response task, as a deployment
  // runs it once the response is on its way.
  const flush = async () => {
    while (pending.length) await pending.shift()!();
  };
  return { mem, app: host(routes, mount), flush };
}

const post = (
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) => ({
  path,
  init: {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  },
});

const signIn = (app: Hono, headers: Record<string, string> = {}) => {
  const { path, init } = post(
    "/auth/sign-in",
    { identifier: "user@example.com", password: "correct-horse-9" },
    headers,
  );
  return app.request(path, init);
};

describe("audit request id is the validated effective id (#304)", () => {
  it("carries the generated id on the audit row when the client sent none", async () => {
    const { mem, app } = await signInApp(true);
    const res = await signIn(app);

    expect(res.status).toBe(200);
    const header = res.headers.get("x-request-id") ?? "";
    expect(header).toMatch(GENERATED_ID);
    expect(mem.audit).toHaveLength(1);
    expect(mem.audit[0]).toMatchObject({
      eventType: "auth.sign_in",
      outcome: "success",
      requestId: header,
    });
  });

  it("replaces an oversized id and audits the replacement, not the client's string", async () => {
    const { mem, app } = await signInApp(true);
    const res = await signIn(app, { "x-request-id": OVERSIZED_ID });

    const header = res.headers.get("x-request-id") ?? "";
    expect(header).toMatch(GENERATED_ID);
    expect(header).not.toBe(OVERSIZED_ID);
    expect(mem.audit[0]?.requestId).toBe(header);
    expect(mem.audit[0]?.requestId).not.toBe(OVERSIZED_ID);
  });

  it("replaces an id with unsafe characters instead of trusting it", async () => {
    const { mem, app } = await signInApp(true);
    const res = await signIn(app, { "x-request-id": UNSAFE_ID });

    const header = res.headers.get("x-request-id") ?? "";
    expect(header).toMatch(GENERATED_ID);
    expect(mem.audit[0]?.requestId).toBe(header);
    expect(mem.audit[0]?.requestId).not.toBe(UNSAFE_ID);
  });

  it("preserves a valid client id end to end", async () => {
    const { mem, app } = await signInApp(true);
    const res = await signIn(app, { "x-request-id": VALID_ID });

    expect(res.headers.get("x-request-id")).toBe(VALID_ID);
    expect(mem.audit[0]?.requestId).toBe(VALID_ID);
  });

  it("audits the id on a failure row too, so a rejected sign-in is traceable", async () => {
    const { mem, app } = await signInApp(true);
    const { path, init } = post(
      "/auth/sign-in",
      { identifier: "user@example.com", password: "wrong-password-9" },
      { "x-request-id": VALID_ID },
    );
    const res = await app.request(path, init);

    expect(res.status).toBe(401);
    expect(res.headers.get("x-request-id")).toBe(VALID_ID);
    expect(mem.audit[0]).toMatchObject({
      outcome: "failure",
      requestId: VALID_ID,
    });
  });

  it("records null rather than the raw header when the host never mounted requestLogger", async () => {
    // The fail-safe direction: with no middleware there is no validated
    // id, so the audit row must not fall back to the client's string.
    const { mem, app } = await signInApp(false);
    const res = await signIn(app, { "x-request-id": VALID_ID });

    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeNull();
    expect(mem.audit[0]?.requestId).toBeNull();
  });

  it("carries the effective id on the OTP audit path as well", async () => {
    const { mem, app, flush } = sendOtpApp(true);
    const { path, init } = post(
      "/auth/send-otp",
      { identifier: "user@example.com" },
      { "x-request-id": VALID_ID },
    );
    const res = await app.request(path, init);
    await flush();

    expect(res.status).toBe(202);
    expect(res.headers.get("x-request-id")).toBe(VALID_ID);
    expect(mem.audit).toHaveLength(1);
    expect(mem.audit[0]?.requestId).toBe(VALID_ID);
  });
});
