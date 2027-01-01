import {
  createMemoryAuthStore, createMemoryDelivery, createMemoryOtpStore,
  createMemorySignUpStore,
} from "@avuny/auth/testing";
import { describe, expect, it } from "vitest";
import { createErpApiApp } from "./app.js";

// Integration proof for the OTP + sign-up mount (issue #83): real
// Hono app, real auth/OTP/sign-up services, in-memory stores. This
// is labelled in-memory proof, never persisted proof: the persisted
// leg waits on Khaled decision 1 (schema/store gate). The memory
// stores share the rows production shares in one database — OTP
// challenges into sign-up, sign-up identities/sessions/identifiers/
// passwords/refresh-tokens into auth — so `/auth/me` on a
// just-signed-up session, sign-in after sign-up and refresh after
// sign-up ARE proven here in-memory.
function setup() {
  const clock = { at: new Date("2026-12-24T12:00:00Z") };
  const now = () => clock.at;
  const otpMem = createMemoryOtpStore();
  const signUpMem = createMemorySignUpStore({ challenges: otpMem.challenges });
  const sink = createMemoryDelivery();
  const pending: Array<() => Promise<void>> = [];
  const { app } = createErpApiApp(
    {
      // Shared identity/session/identifier/password rows, as
      // production shares one database.
      store: createMemoryAuthStore({
        identities: signUpMem.identities,
        sessions: signUpMem.sessions,
        identifiers: signUpMem.identifiers,
        passwords: signUpMem.passwords,
        refreshTokens: signUpMem.refreshTokens,
      }).store,
      keys: {
        identifierHmacKey: "test-hmac", keyVersion: 1,
        accessTokenKey: "test-signing", accessTokenKid: "k1",
      },
      now,
    },
    // The suite sends Origin headers; the Origin check is closed by
    // default, so the harness configures the allowlist a deployment would.
    { allowedOrigins: ["https://erp.example"] },
    {
      otpStore: otpMem.store,
      signUpStore: signUpMem.store,
      delivery: sink.delivery,
      keys: {
        otpSecret: "test-otp-secret", keyVersion: 1,
        proofSecret: "test-proof-secret", proofKid: "p1",
      },
      scheduleAfterResponse: (task) => { pending.push(task); },
      now,
    },
    // Snapshot-shape test below reads /openapi.json; docs are
    // gated off by default (#162 7B), opt in explicitly here.
    { docsEnabled: true },
  );
  const flushDelivery = async () => {
    for (const task of pending.splice(0)) await task();
  };
  return { app, clock, sink, flushDelivery };
}

const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

type Setup = ReturnType<typeof setup>;

/** Send an OTP through the real route and read the code from the sink. */
async function sendOtp({ app, sink, flushDelivery }: Setup, identifier: string) {
  const before = sink.sent.length;
  const res = await app.request("/auth/send-otp", json({ identifier }));
  expect(res.status).toBe(202);
  const body = await res.json() as { challengeId: string };
  expect(body).not.toHaveProperty("code");
  await flushDelivery();
  expect(sink.sent.length).toBe(before + 1);
  const delivered = sink.sent[sink.sent.length - 1];
  expect(delivered.to).toBe(identifier);
  return { challengeId: body.challengeId, code: delivered.code };
}

async function proofFor(setupResult: Setup, identifier: string) {
  const { challengeId, code } = await sendOtp(setupResult, identifier);
  const res = await setupResult.app.request(
    "/auth/verify-otp", json({ challengeId, code }),
  );
  expect(res.status).toBe(200);
  const body = await res.json() as { verificationToken: string };
  return body.verificationToken;
}

describe("erp/api OTP + sign-up mount (in-memory proof)", () => {
  it("web: send -> wrong code translated -> verify -> weak password 422, proof redeemable -> sign-up 201 cookie-only", async () => {
    const s = setup();
    const identifier = "new-web@example.com";
    const { challengeId, code } = await sendOtp(s, identifier);

    const wrong = code === "000000" ? "111111" : "000000";
    const bad = await s.app.request("/auth/verify-otp", {
      ...json({ challengeId, code: wrong }),
      headers: { "content-type": "application/json", "accept-language": "ar-EG,ar;q=0.9" },
    });
    expect(bad.status).toBe(400);
    const badBody = await bad.json() as { error: string; messageKey: string; msg: string };
    expect(badBody.error).toBe("OTP_INVALID");
    expect(badBody.messageKey).toBe("auth:errors.OTP_INVALID");
    expect(badBody.msg).not.toBe(badBody.messageKey); // Arabic catalogue filled it

    const verified = await s.app.request(
      "/auth/verify-otp", json({ challengeId, code }),
    );
    expect(verified.status).toBe(200);
    const { verificationToken } = await verified.json() as { verificationToken: string };

    // D-AUTH-05: weak password is 422 and leaves the proof usable.
    const weak = await s.app.request("/auth/sign-up", json(
      { verificationToken, identifier, password: "short" },
      { origin: "https://erp.example" },
    ));
    expect(weak.status).toBe(422);
    expect(await weak.json()).toMatchObject({
      error: "WEAK_PASSWORD", messageKey: "auth:errors.WEAK_PASSWORD",
    });

    const res = await s.app.request("/auth/sign-up", json(
      { verificationToken, identifier, password: "correct-horse-9" },
      { origin: "https://erp.example" },
    ));
    expect(res.status).toBe(201);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("refresh_token=");
    expect(cookie.toLowerCase()).toContain("httponly");
    const body = await res.json() as {
      identityId: string; sessionId: string; accessToken: string;
      refreshToken?: string;
    };
    expect(body.refreshToken).toBeUndefined(); // cookie in, cookie out
    expect(body.identityId).toEqual(expect.any(String));
    expect(body.sessionId).toEqual(expect.any(String));
    expect(body.accessToken).toEqual(expect.any(String));

    // Session proof (issue #83 criterion 4, in-memory): /auth/me reads
    // the session sign-up just minted, same identity + session ids.
    const me = await s.app.request("/auth/me", {
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({
      identityId: body.identityId,
      sessionId: body.sessionId,
    });
  });

  it("mobile: sign-up returns the refresh token in the body, no cookie", async () => {
    const s = setup();
    const identifier = "new-mobile@example.com";
    const verificationToken = await proofFor(s, identifier);
    const res = await s.app.request("/auth/sign-up", json(
      { verificationToken, identifier, password: "correct-horse-9" },
      { "x-client-platform": "mobile" },
    ));
    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toMatchObject({ refreshToken: expect.any(String) });
  });

  it("duplicate identifier: fresh proof, sign-up answers 401 INVALID_CREDENTIALS", async () => {
    const s = setup();
    const identifier = "dup@example.com";
    const first = await proofFor(s, identifier);
    const created = await s.app.request("/auth/sign-up", json(
      { verificationToken: first, identifier, password: "correct-horse-9" },
      { "x-client-platform": "mobile" },
    ));
    expect(created.status).toBe(201);

    s.clock.at = new Date(s.clock.at.getTime() + 61_000); // past resend cooldown
    const second = await proofFor(s, identifier);
    const res = await s.app.request("/auth/sign-up", json(
      { verificationToken: second, identifier, password: "correct-horse-9" },
      { "x-client-platform": "mobile" },
    ));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "INVALID_CREDENTIALS" });
  });

  it("D-AUTH-07 no-reissue: a second send closes the first challenge", async () => {
    const s = setup();
    const identifier = "reissue@example.com";
    const first = await sendOtp(s, identifier);
    s.clock.at = new Date(s.clock.at.getTime() + 61_000);
    const second = await sendOtp(s, identifier);
    const stale = await s.app.request(
      "/auth/verify-otp", json({ challengeId: first.challengeId, code: first.code }),
    );
    expect(stale.status).toBe(400);
    const fresh = await s.app.request(
      "/auth/verify-otp", json({ challengeId: second.challengeId, code: second.code }),
    );
    expect(fresh.status).toBe(200);
  });

  it("sign-in after sign-up: same credentials 200 + /auth/me, wrong password 401", async () => {
    const s = setup();
    const identifier = "returning@example.com";
    const verificationToken = await proofFor(s, identifier);
    const created = await s.app.request("/auth/sign-up", json(
      { verificationToken, identifier, password: "correct-horse-9" },
      { "x-client-platform": "mobile" },
    ));
    expect(created.status).toBe(201);
    const createdBody = await created.json() as { identityId: string };

    const wrong = await s.app.request("/auth/sign-in", json(
      { identifier, password: "wrong-horse-9" },
      { "x-client-platform": "mobile" },
    ));
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toMatchObject({ error: "INVALID_CREDENTIALS" });

    const res = await s.app.request("/auth/sign-in", json(
      { identifier, password: "correct-horse-9" },
      { "x-client-platform": "mobile" },
    ));
    expect(res.status).toBe(200);
    const body = await res.json() as {
      identityId: string; sessionId: string; accessToken: string;
    };
    expect(body.identityId).toBe(createdBody.identityId);

    const me = await s.app.request("/auth/me", {
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({
      identityId: body.identityId,
      sessionId: body.sessionId,
    });
  });

  it("web refresh after sign-up: cookie rotates, body stays token-free, /auth/me same session", async () => {
    const s = setup();
    const identifier = "refresh-web@example.com";
    const verificationToken = await proofFor(s, identifier);
    const created = await s.app.request("/auth/sign-up", json(
      { verificationToken, identifier, password: "correct-horse-9" },
      { origin: "https://erp.example" },
    ));
    expect(created.status).toBe(201);
    const createdBody = await created.json() as {
      identityId: string; sessionId: string;
    };
    const cookiePair = (created.headers.get("set-cookie") ?? "").split(";")[0];
    expect(cookiePair).toMatch(/^refresh_token=.+/);

    // The refresh #83's signed-in landing will execute: cookie in,
    // cookie out (plan 4.6), CSRF header required on the cookie path.
    const refreshed = await s.app.request("/auth/refresh", json({}, {
      origin: "https://erp.example",
      cookie: cookiePair,
      "x-requested-with": "XMLHttpRequest",
    }));
    expect(refreshed.status).toBe(200);
    const rotatedPair = (refreshed.headers.get("set-cookie") ?? "").split(";")[0];
    expect(rotatedPair).toMatch(/^refresh_token=.+/);
    expect(rotatedPair).not.toBe(cookiePair);
    const body = await refreshed.json() as {
      identityId: string; sessionId: string; accessToken: string;
      refreshToken?: string;
    };
    expect(body.refreshToken).toBeUndefined();
    expect(body.identityId).toBe(createdBody.identityId);
    expect(body.sessionId).toBe(createdBody.sessionId);

    const me = await s.app.request("/auth/me", {
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({
      identityId: createdBody.identityId,
      sessionId: createdBody.sessionId,
    });
  });

  it("mobile refresh after sign-up: body token rotates, no cookie", async () => {
    const s = setup();
    const identifier = "refresh-mobile@example.com";
    const verificationToken = await proofFor(s, identifier);
    const created = await s.app.request("/auth/sign-up", json(
      { verificationToken, identifier, password: "correct-horse-9" },
      { "x-client-platform": "mobile" },
    ));
    expect(created.status).toBe(201);
    const createdBody = await created.json() as {
      identityId: string; sessionId: string; refreshToken: string;
    };

    const refreshed = await s.app.request("/auth/refresh", json(
      { refreshToken: createdBody.refreshToken },
      { "x-client-platform": "mobile" },
    ));
    expect(refreshed.status).toBe(200);
    expect(refreshed.headers.get("set-cookie")).toBeNull();
    const body = await refreshed.json() as {
      identityId: string; sessionId: string; refreshToken: string;
    };
    expect(body.identityId).toBe(createdBody.identityId);
    expect(body.sessionId).toBe(createdBody.sessionId);
    expect(body.refreshToken).toEqual(expect.any(String));
    expect(body.refreshToken).not.toBe(createdBody.refreshToken);
  });

  it("mounted app serves exactly the sixteen auth paths in OpenAPI", async () => {
    const { app } = setup();
    const doc = await app.request("/openapi.json");
    expect(doc.status).toBe(200);
    const body = await doc.json() as { paths: Record<string, unknown> };
    expect(Object.keys(body.paths).sort()).toEqual([
      // The two S3 account routes (#12) are mounted by the same condition as
      // the OTP mount: both need the proof keys the reset verifies with.
      // #12 add: the same mount, a new path - adding a sign-in method is its
      // own route, so the count moves from fifteen to sixteen here.
      "/auth/identifiers",
      "/auth/identifiers/{identifierId}",
      "/auth/me", "/auth/password", "/auth/password/forgot", "/auth/password/reset",
      "/auth/re-auth", "/auth/refresh",
      // #383: the two issuance routes above, mounted with the account routes
      // because without them the reset and removal endpoints cannot be reached
      // by a client at all.
      "/auth/send-otp",
      "/auth/sessions", "/auth/sessions/sign-out-all", "/auth/sessions/{sessionId}",
      "/auth/sign-in", "/auth/sign-out", "/auth/sign-up", "/auth/verify-otp",
    ]);
  });
});
