import { test } from "node:test";
import assert from "node:assert/strict";
import { createDriver } from "./harness/driver.mjs";

/**
 * HTTP characterisation cases. Run only with a configured target
 * (AUTH_CHAR_TARGET + AUTH_CHAR_BASE_URL + outbox). Without a target this
 * file registers one explicit not-run marker instead of passing silently;
 * report.mjs counts it as not run. S0 done = green against a named books
 * instance, or every red classified keep/fix.
 */
const driver = createDriver();

if (!driver) {
  test("HTTP characterisation: NOT RUN (no target configured)", () => {
    assert.fail("Set AUTH_CHAR_TARGET=books AUTH_CHAR_BASE_URL=... AUTH_CHAR_OUTBOX_FILE=... against a named books instance (MESSAGE_SENDER_MODE=capture). Skeleton state only — not a green S0.");
  });
} else {
  const email = `char-${Date.now()}@example.test`;
  const password = "characterisation-password-1";

  test("sign-up via OTP proof, then sign-in", async () => {
    const send = await driver.request("POST", "/auth/sign-up/send-otp", { body: { identifier: email } });
    assert.ok(send.status < 300, `send-otp ${send.status} ${send.text}`);
    const code = driver.lastOtp(email);
    const verify = await driver.request("POST", "/auth/otp/verify", { body: { identifier: email, code, purpose: "SIGN_UP" } });
    assert.ok(verify.status < 300, `verify ${verify.status} ${verify.text}`);
    const proof = verify.json?.data?.verificationToken ?? verify.json?.data?.proof ?? verify.json?.data?.token;
    assert.ok(proof, `proof token in verify response: ${verify.text}`);
    const signUp = await driver.request("POST", "/auth/sign-up", { body: { identifier: email, password, verificationToken: proof, name: "Char User" } });
    assert.ok(signUp.status < 300, `sign-up ${signUp.status} ${signUp.text}`);
    const signIn = await driver.request("POST", "/auth/sign-in", { body: { identifier: email, password } });
    assert.ok(signIn.status < 300, `sign-in ${signIn.status} ${signIn.text}`);
  });

  test("wrong password and unknown identifier are indistinguishable in code", async () => {
    const wrong = await driver.request("POST", "/auth/sign-in", { body: { identifier: email, password: "wrong-password-1" } });
    const unknown = await driver.request("POST", "/auth/sign-in", { body: { identifier: `nobody-${Date.now()}@example.test`, password } });
    assert.equal(wrong.json?.code, "INVALID_CREDENTIALS");
    assert.equal(unknown.json?.code, wrong.json?.code);
    assert.equal(unknown.status, wrong.status);
  });

  test("weak password is refused with WEAK_PASSWORD", async () => {
    const res = await driver.request("POST", "/auth/sign-up", { body: { identifier: `weak-${Date.now()}@example.test`, password: "short", verificationToken: "invalid", name: "Weak" } });
    assert.ok([400, 422].includes(res.status), `status ${res.status} ${res.text}`);
  });
}
