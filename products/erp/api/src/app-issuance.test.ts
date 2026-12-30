import { hashPassword } from "@avuny/auth";
import {
  createMemoryAuthStore, createMemoryDelivery, createMemoryOtpStore,
  createMemorySignUpStore,
} from "@avuny/auth/testing";
import { describe, expect, it } from "vitest";
import { createErpApiApp } from "./app.js";

// Integration proof for #383, through the MOUNTED ERP app rather than the
// package's own routers: the endpoints #376 added were correct and
// unreachable, because the mount issued SIGN_UP proofs only. This file is the
// proof that a real client can now complete both journeys end to end - a
// forgotten-password reset, and a re-authentication that removes a second
// identifier - over HTTP, with no direct service calls anywhere in the flow.
//
// In-memory stores, labelled as such: the persisted leg is CI's Postgres
// suite, not this file.

const primary = "mounted-primary@example.com";
const secondary = "mounted-secondary@example.com";
const password = "correct-horse-9";
const newPassword = "another-horse-9";
const origin = "https://erp.example";

async function setup() {
  const clock = { at: new Date("2026-12-30T09:00:00Z") };
  const now = () => clock.at;
  const otpMem = createMemoryOtpStore();
  const signUpMem = createMemorySignUpStore({ challenges: otpMem.challenges });
  const sink = createMemoryDelivery();
  const pending: Array<() => Promise<void>> = [];

  const mem = createMemoryAuthStore({
    identities: signUpMem.identities,
    sessions: signUpMem.sessions,
    identifiers: signUpMem.identifiers,
    passwords: signUpMem.passwords,
    refreshTokens: signUpMem.refreshTokens,
    challenges: otpMem.challenges,
  });
  mem.seedIdentity({
    identifier: { type: "email", valueNormalised: primary, isPrimary: true, verifiedAt: new Date() },
    extraIdentifiers: [
      { type: "email", valueNormalised: secondary, isPrimary: false, verifiedAt: new Date() },
    ],
    passwordHash: await hashPassword(password),
  });

  const { app } = createErpApiApp(
    {
      store: mem.store,
      keys: {
        identifierHmacKey: "test-hmac", keyVersion: 1,
        accessTokenKey: "test-signing", accessTokenKid: "k1",
      },
      now,
    },
    { allowedOrigins: [origin] },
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
  );

  // Every request flushes the scheduled delivery first: a send is only real
  // once the delivery port has run.
  const flush = async () => {
    for (const task of pending.splice(0)) await task();
  };

  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json", origin, ...headers },
      body: JSON.stringify(body),
    });
    await flush();
    return res;
  };

  /**
   * Verify the newest delivered code into a proof. The challenge id comes from
   * the send response, the code from the sink: neither is guessed, and the code
   * never appears in a response body.
   */
  const proofFor = async (challengeId: string) => {
    await flush();
    const code = sink.sent[sink.sent.length - 1]!.code;
    const verified = await post("/auth/verify-otp", { challengeId, code });
    expect(verified.status).toBe(200);
    return ((await verified.json()) as { verificationToken: string }).verificationToken;
  };

  return { app, mem, sink, post, proofFor, flush };
}

describe("#383 issuance, end to end through the mounted ERP app", () => {
  it("a forgotten-password reset completes over HTTP", async () => {
    const { post, proofFor, sink } = await setup();

    const sent = await post("/auth/password/forgot", { identifier: primary });
    expect(sent.status).toBe(202);
    const sentBody = (await sent.json()) as { challengeId: string };
    expect(sentBody).not.toHaveProperty("code");
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]!.to).toBe(primary);

    const proof = await proofFor(sentBody.challengeId);
    const reset = await post("/auth/password/reset", {
      verificationToken: proof,
      identifier: primary,
      newPassword,
    });
    expect(reset.status).toBe(200);

    // And the new password is the one that works now.
    const signedIn = await post("/auth/sign-in", {
      identifier: primary, password: newPassword, platform: "web",
    });
    expect(signedIn.status).toBe(200);
  });

  it("a re-authentication proof removes a second identifier over HTTP", async () => {
    const { app, post, proofFor, sink, mem } = await setup();

    const signedIn = await post("/auth/sign-in", {
      identifier: primary, password, platform: "web",
    });
    expect(signedIn.status).toBe(200);
    const session = (await signedIn.json()) as { accessToken: string };

    const reAuth = await post(
      "/auth/re-auth",
      { identifier: primary },
      { authorization: `Bearer ${session.accessToken}` },
    );
    expect(reAuth.status).toBe(202);
    const reAuthBody = (await reAuth.json()) as { challengeId: string };
    expect(sink.sent[sink.sent.length - 1]!.to).toBe(primary);

    const proof = await proofFor(reAuthBody.challengeId);
    const found = await mem.store.findIdentifier("email", secondary);
    expect(found).not.toBeNull();

    // DELETE, not the POST helper: the removal route is a DELETE, and posting
    // to it answers 404 because no such POST path exists.
    const removed = await app.request(`/auth/identifiers/${found!.identifier.id}`, {
      method: "DELETE",
      headers: {
        origin,
        authorization: `Bearer ${session.accessToken}`,
        "x-reauth-proof": proof,
      },
    });
    expect(removed.status).toBe(200);
    expect(await mem.store.findIdentifier("email", secondary)).toBeNull();
  });
});
