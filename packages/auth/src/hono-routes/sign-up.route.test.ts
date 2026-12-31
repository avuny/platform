import { describe, expect, it } from "vitest";
import { sessionTokensSchema } from "../contracts.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryOtpStore } from "../otp/testing.js";
import { createSignUpRoutes, type SignUpRoutesOptions } from "./sign-up.route.js";
import { createSignUpService, type SignUpKeys } from "../signup/service.js";
import { createMemorySignUpStore } from "../signup/testing.js";

const keys: OtpKeys & SignUpKeys = {
  otpSecret: "test-otp-secret", keyVersion: 1,
  proofSecret: "test-proof-secret", proofKid: "p1",
  accessTokenKey: "test-access-token-key", accessTokenKid: "a1",
};

const ip = "203.0.113.7";

async function setup(options: SignUpRoutesOptions = {}) {
  const otpMem = createMemoryOtpStore();
  const signupMem = createMemorySignUpStore({ challenges: otpMem.challenges });
  const clock = { at: new Date("2026-12-24T10:00:00Z") };
  const now = () => clock.at;
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const service = createSignUpService({ store: signupMem.store, keys, now });
  const app = createSignUpRoutes(service, { allowAnyOrigin: true, ...options });

  /** A proof the OTP service really issued, as a client would hold. */
  async function proofFor(identifier: string) {
    const issued = await otp.issue({ purpose: "SIGN_UP", identifier, ip, userAgent: "test" });
    if (!issued.ok) throw new Error(issued.error);
    const verified = await otp.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip, userAgent: "test",
    });
    if (!verified.ok) throw new Error(verified.error);
    return verified.data.verificationToken;
  }

  return { signupMem, clock, app, proofFor };
}

const post = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

describe("sign-up route", () => {
  it("answers 201 on web with an HttpOnly refresh cookie and no refresh token in the body", async () => {
    const { app, proofFor } = await setup({ nodeEnv: "production" });
    const identifier = "newuser@example.com";
    const token = await proofFor(identifier);
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: token, identifier, password: "correct-horse-9" }, {
        origin: "https://erp.example.com",
      }),
    );
    expect(res.status).toBe(201);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("refresh_token=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("Path=/auth");
    const body = await res.json() as Record<string, unknown>;
    expect(body).not.toHaveProperty("refreshToken");
    // Everything the contract promises except the cookie-only token.
    expect(sessionTokensSchema.omit({ refreshToken: true }).safeParse(body).success).toBe(true);
  });

  it("answers 201 on mobile with the refresh token in the body and no cookie", async () => {
    const { app, proofFor } = await setup();
    const identifier = "mobile@example.com";
    const token = await proofFor(identifier);
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: token, identifier, password: "correct-horse-9" }, {
        "x-client-platform": "mobile",
      }),
    );
    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie")).toBeNull();
    const body = await res.json();
    expect(sessionTokensSchema.safeParse(body).success).toBe(true);
  });

  it("resolves web when a refresh cookie arrives, whatever the client claims", async () => {
    // Plan 4.6 / delta 73: a refresh token that arrived as a cookie
    // leaves only as a cookie. Mobile header, cookie present, no Origin
    // is the script-claims-mobile case, and it must get the web shape.
    const { app, proofFor } = await setup({ nodeEnv: "production" });
    const identifier = "cookie@example.com";
    const token = await proofFor(identifier);
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: token, identifier, password: "correct-horse-9" }, {
        "x-client-platform": "mobile",
        cookie: "refresh_token=stale-session",
      }),
    );
    expect(res.status).toBe(201);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("refresh_token=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Path=/auth");
    const body = await res.json() as Record<string, unknown>;
    expect(body).not.toHaveProperty("refreshToken");
  });

  it("refuses an invalid proof with the contract's error body", async () => {
    const { app } = await setup();
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: "not-a-proof", identifier: "x@example.com", password: "correct-horse-9" }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("refuses a proof issued for another destination", async () => {
    const { app, proofFor } = await setup();
    const token = await proofFor("someone-else@example.com");
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: token, identifier: "attacker@example.com", password: "correct-horse-9" }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("answers 422 WEAK_PASSWORD and leaves the proof usable", async () => {
    const { app, proofFor } = await setup();
    const identifier = "weak@example.com";
    const token = await proofFor(identifier);
    const weak = await app.request(
      "/auth/sign-up",
      post({ verificationToken: token, identifier, password: "short" }),
    );
    expect(weak.status).toBe(422);
    expect(await weak.json()).toMatchObject({ error: "WEAK_PASSWORD" });
    // Same proof, valid password: the weak attempt spent nothing.
    const good = await app.request(
      "/auth/sign-up",
      post({ verificationToken: token, identifier, password: "correct-horse-9" }),
    );
    expect(good.status).toBe(201);
  });

  it("answers 422 VALIDATION_ERROR when the identifier is missing", async () => {
    const { app } = await setup();
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: "x", password: "correct-horse-9" }),
    );
    expect(res.status).toBe(422);
    const body = await res.json() as Record<string, unknown>;
    expect(body).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(JSON.stringify(body)).toContain("identifier");
  });

  it("answers 401 when the identifier is already registered", async () => {
    const { app, clock, proofFor } = await setup();
    const identifier = "dup@example.com";
    const first = await proofFor(identifier);
    expect((await app.request(
      "/auth/sign-up",
      post({ verificationToken: first, identifier, password: "correct-horse-9" }),
    )).status).toBe(201);
    // A second proof for the same identifier, past the resend cooldown.
    clock.at = new Date(clock.at.getTime() + 61_000);
    const second = await proofFor(identifier);
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: second, identifier, password: "correct-horse-9" }),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "INVALID_CREDENTIALS" });
  });

  it("publishes both 422 bodies in the OpenAPI document", async () => {
    const { app } = await setup();
    const doc = app.getOpenAPIDocument({
      openapi: "3.1.0",
      info: { title: "auth", version: "0" },
    }) as { paths: Record<string, { post: { responses: Record<string, { content?: Record<string, { schema?: unknown }> }> } }> };
    const responses = doc.paths["/auth/sign-up"]!.post.responses;
    const schema = JSON.stringify(responses["422"]!.content!["application/json"]!.schema);
    // Both the validation body and the auth error body are described.
    expect(schema).toContain("VALIDATION_ERROR");
    expect(schema).toContain("messageKey");
  });

  it("refuses an Origin outside the allowlist before any account work", async () => {
    const { app, signupMem, proofFor } = await setup({ allowedOrigins: ["https://erp.example.com"] });
    const identifier = "origin@example.com";
    const token = await proofFor(identifier);
    const res = await app.request(
      "/auth/sign-up",
      post({ verificationToken: token, identifier, password: "correct-horse-9" }, {
        origin: "https://evil.example.com",
      }),
    );
    expect(res.status).toBe(403);
    expect(signupMem.identities.size).toBe(0);
  });
});
