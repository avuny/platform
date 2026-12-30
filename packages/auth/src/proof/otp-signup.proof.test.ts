import { describe, expect, it } from "vitest";
import { sessionTokensSchema } from "../contracts.js";
import { AuthErrorCode, authErrorMessageKey } from "../errors.js";
import { createOtpRoutes, type OtpRoutesOptions } from "../hono-routes/otp-routes.js";
import { createSignUpRoutes, type SignUpRoutesOptions } from "../hono-routes/sign-up.route.js";
import { otpPolicy } from "../otp/policy.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "../otp/testing.js";
import { createSignUpService, type SignUpKeys } from "../signup/service.js";
import { createMemorySignUpStore } from "../signup/testing.js";

// #83 proof slice, auth half. Issue #83 proves sign-up with OTP in erp/web and
// erp/mobile; the screens prove the visuals, and this file proves the auth
// behaviour those screens sit on, through the real route handlers a host
// mounts. It exists so the #83 runbook can cite one command and one output
// instead of five scattered unit files:
//
//   pnpm --filter @avuny/auth exec vitest run src/proof/otp-signup.proof.test.ts
//
// Each step maps to an #83 acceptance criterion: the code reaches the capture
// sink (AC3), a wrong and an expired code answer their translated message keys
// (AC3), a second request inside the cooldown issues no second code (AC3,
// D-AUTH-07), a weak password is refused before the proof is spent (AC3,
// D-AUTH-05), and a verified proof yields a session (AC4).
//
// Nothing here is faked: the codes are the ones the service generated, the
// sink is the same in-memory delivery the package tests use, and every
// assertion fails if the behaviour it names is removed.

const keys: OtpKeys & SignUpKeys = {
  otpSecret: "proof-otp-secret",
  keyVersion: 1,
  proofSecret: "proof-proof-secret",
  proofKid: "p1",
  accessTokenKey: "proof-access-token-key",
  accessTokenKid: "a1",
};

const identifier = "proof-signup@example.com";
const strongPassword = "correct-horse-9";

const post = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

// The number of steps this proof claims to walk. The summary at the end prints
// the recorded passes against this fixed number, never against the length of
// the list it is printing: a list compared with itself can only ever read
// "9/9", so a dropped step or a skipped assertion would still look complete.
// Adding or removing a step means changing this number in the same commit.
const EXPECTED_STEPS = 9;

async function harness(
  otpOptions: Partial<Omit<OtpRoutesOptions, "delivery">> = {},
  signUpOptions: SignUpRoutesOptions = {},
) {
  const otpMem = createMemoryOtpStore();
  const signupMem = createMemorySignUpStore({ challenges: otpMem.challenges });
  const sink = createMemoryDelivery();
  const clock = { at: new Date("2026-12-29T18:00:00Z") };
  const now = () => clock.at;
  const otpService = createOtpService({ store: otpMem.store, keys, now });
  const signUpService = createSignUpService({ store: signupMem.store, keys, now });
  const pending: Array<() => Promise<void>> = [];
  const otpApp = createOtpRoutes(otpService, {
    delivery: sink.delivery,
    scheduleAfterResponse: (task) => {
      pending.push(task);
    },
    ...otpOptions,
  });
  const signUpApp = createSignUpRoutes(signUpService, { allowAnyOrigin: true, ...signUpOptions });
  const flush = async () => {
    while (pending.length) await pending.shift()!();
  };
  const sendOtp = async (value: string = identifier) => {
    const res = await otpApp.request("/auth/send-otp", post({ identifier: value }));
    await flush();
    return res;
  };
  const verify = async (challengeId: string, code: string) =>
    otpApp.request("/auth/verify-otp", post({ challengeId, code }));
  return { sink, clock, otpApp, signUpApp, sendOtp, verify };
}

describe("#83 auth proof: sign-up with OTP", () => {
  it("walks every auth step the #83 runbook needs, in one pass", async () => {
    const { sink, clock, signUpApp, sendOtp, verify } = await harness();
    const steps: Array<{ step: string; criterion: string; result: "PASS" | "FAIL" }> = [];
    /** Send, read the code off the sink, verify it: a usable proof for `value`. */
    const proofFor = async (value: string) => {
      const sentFor = await sendOtp(value);
      expect(sentFor.status).toBe(202);
      const body = (await sentFor.json()) as { challengeId: string };
      const codeFor = sink.sent[sink.sent.length - 1]!.code;
      const verifiedFor = await verify(body.challengeId, codeFor);
      expect(verifiedFor.status).toBe(200);
      return ((await verifiedFor.json()) as { verificationToken: string }).verificationToken;
    };

    // AC3: the code reaches the capture sink, addressed to the identifier, and
    // never appears in the response body.
    const sent = await sendOtp();
    expect(sent.status).toBe(202);
    const sentBody = (await sent.json()) as { challengeId: string; expiresAt: string };
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]?.to).toBe(identifier);
    const code = sink.sent[0]!.code;
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(sentBody)).not.toContain(code);
    steps.push({ step: "code delivered to capture sink", criterion: "AC3", result: "PASS" });

    // AC3: a wrong code answers the translated OTP_INVALID key, not a bare error.
    const wrongCode = code === "000000" ? "111111" : "000000";
    const wrong = await verify(sentBody.challengeId, wrongCode);
    expect(wrong.status).toBe(400);
    const wrongBody = (await wrong.json()) as { error: string; messageKey?: string };
    expect(wrongBody.error).toBe(AuthErrorCode.OTP_INVALID);
    // The key must be present and equal. `messageKey ?? expected` compares the
    // expectation against itself when the route omits the field, so it holds
    // for a body that carries no key at all.
    expect(wrongBody.messageKey).toBe(authErrorMessageKey.OTP_INVALID);
    steps.push({ step: "wrong code answers OTP_INVALID key", criterion: "AC3", result: "PASS" });

    // AC3 / D-AUTH-07: a second request inside the cooldown issues no second
    // code and says why.
    const resend = await sendOtp();
    expect(resend.status).toBe(429);
    const resendBody = (await resend.json()) as { error: string };
    expect(resendBody.error).toBe(AuthErrorCode.OTP_RESEND_TOO_SOON);
    expect(sink.sent).toHaveLength(1);
    steps.push({ step: "resend inside cooldown issues no code", criterion: "AC3", result: "PASS" });

    // AC3: an expired code answers OTP_EXPIRED. A fresh challenge, then the
    // clock moves past its expiry. The cooldown has to pass first, or the send
    // is refused as a resend rather than issued.
    clock.at = new Date(clock.at.getTime() + (otpPolicy.resendCooldownSeconds + 1) * 1000);
    const fresh = await sendOtp();
    expect(fresh.status).toBe(202);
    const freshBody = (await fresh.json()) as { challengeId: string; expiresAt: string };
    const freshCode = sink.sent[sink.sent.length - 1]!.code;
    clock.at = new Date(Date.parse(freshBody.expiresAt) + 1_000);
    const expired = await verify(freshBody.challengeId, freshCode);
    expect(expired.status).toBe(400);
    const expiredBody = (await expired.json()) as { error: string };
    expect(expiredBody.error).toBe(AuthErrorCode.OTP_EXPIRED);
    steps.push({ step: "expired code answers OTP_EXPIRED", criterion: "AC3", result: "PASS" });

    // A verification proof to spend on the sign-up steps below.
    clock.at = new Date(clock.at.getTime() + (otpPolicy.resendCooldownSeconds + 1) * 1000);
    const proven = await sendOtp();
    expect(proven.status).toBe(202);
    const provenBody = (await proven.json()) as { challengeId: string };
    const provenCode = sink.sent[sink.sent.length - 1]!.code;
    const verified = await verify(provenBody.challengeId, provenCode);
    expect(verified.status).toBe(200);
    const verificationToken = ((await verified.json()) as { verificationToken: string })
      .verificationToken;
    expect(typeof verificationToken).toBe("string");
    steps.push({ step: "correct code yields a verification proof", criterion: "AC3", result: "PASS" });

    // AC3 / D-AUTH-05: a weak password is refused with its own key, before the
    // proof is spent, so the same proof still works afterwards.
    const weak = await signUpApp.request(
      "/auth/sign-up",
      post({ verificationToken, identifier, password: "short" }),
    );
    expect(weak.status).toBe(422);
    const weakBody = (await weak.json()) as { error?: string; messageKey?: string };
    // Presence first, then equality: `error ?? WEAK_PASSWORD` is satisfied by a
    // refusal that names no code at all, which is the case this step exists to
    // rule out.
    expect(weakBody.error).toBe(AuthErrorCode.WEAK_PASSWORD);
    expect(weakBody.messageKey).toBe(authErrorMessageKey.WEAK_PASSWORD);
    steps.push({ step: "weak password refused before proof is spent", criterion: "AC3", result: "PASS" });

    // AC4: the same proof then creates the account and issues a session.
    const signedUp = await signUpApp.request(
      "/auth/sign-up",
      post({ verificationToken, identifier, password: strongPassword }),
    );
    expect(signedUp.status).toBe(201);
    const session = (await signedUp.json()) as Record<string, unknown>;
    expect(sessionTokensSchema.omit({ refreshToken: true }).safeParse(session).success).toBe(true);
    steps.push({ step: "verified proof creates the account and a session", criterion: "AC4", result: "PASS" });

    // AC3: a proof that has expired is refused at sign-up rather than redeemed.
    // Fresh identifiers throughout, because a duplicate identifier answers its
    // own refusal and would hide the one this step is named for.
    const expiredIdentifier = "proof-signup-expired@example.com";
    const expiredProof = await proofFor(expiredIdentifier);
    clock.at = new Date(clock.at.getTime() + (otpPolicy.proofTtlSeconds + 1) * 1000);
    const expiredSignUp = await signUpApp.request(
      "/auth/sign-up",
      post({ verificationToken: expiredProof, identifier: expiredIdentifier, password: strongPassword }),
    );
    expect(expiredSignUp.status).toBe(400);
    expect(((await expiredSignUp.json()) as { error: string }).error).toBe(
      AuthErrorCode.VERIFICATION_TOKEN_INVALID,
    );
    steps.push({ step: "expired proof refused at sign-up", criterion: "AC3", result: "PASS" });

    // AC3: a proof minted for one identifier cannot be spent on another. The
    // proof is real and unexpired; only the identifier disagrees, so this is
    // the binding being tested and nothing else.
    const mintedFor = "proof-signup-minted-for@example.com";
    const spentOn = "proof-signup-spent-on@example.com";
    const mismatched = await proofFor(mintedFor);
    const crossedSignUp = await signUpApp.request(
      "/auth/sign-up",
      post({ verificationToken: mismatched, identifier: spentOn, password: strongPassword }),
    );
    expect(crossedSignUp.status).toBe(400);
    expect(((await crossedSignUp.json()) as { error: string }).error).toBe(
      AuthErrorCode.VERIFICATION_TOKEN_INVALID,
    );
    steps.push({ step: "proof for another identifier refused at sign-up", criterion: "AC3", result: "PASS" });

    // One stable, greppable summary for the #83 runbook to cite. The numerator
    // is the steps that recorded a PASS and the denominator is the fixed count
    // above, so a short run prints short and fails here.
    for (const s of steps) console.log(`PROOF otp-signup | ${s.criterion} | ${s.result} | ${s.step}`);
    const passed = steps.filter((s) => s.result === "PASS").length;
    console.log(`PROOF otp-signup | SUMMARY | ${passed}/${EXPECTED_STEPS} steps PASS`);
    expect(steps).toHaveLength(EXPECTED_STEPS);
    expect(passed).toBe(EXPECTED_STEPS);
  }, 30_000);
});
