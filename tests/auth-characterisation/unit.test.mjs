import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CASES } from "./harness/cases.mjs";
import { createDriver } from "./harness/driver.mjs";

const snapshot = JSON.parse(readFileSync(new URL("./snapshots/books-auth-surface.json", import.meta.url), "utf8"));

test("snapshot pins OTP purposes adopted verbatim", () => {
  assert.deepEqual(snapshot.otpPurposes, ["SIGN_UP", "FORGET_PASSWORD", "ADD_IDENTIFIER", "UPDATE_IDENTIFIER"]);
});

test("snapshot pins measured parameters matching plan Q2/Q4 defaults", () => {
  assert.equal(snapshot.parameters.accessTokenTtl, "15m");
  assert.equal(snapshot.parameters.refreshTokenTtl, "30d");
  assert.equal(snapshot.parameters.sessionAbsoluteTtl, "90d");
  assert.equal(snapshot.parameters.signinMaxFailuresPerIdentifier, 5);
  assert.equal(snapshot.parameters.signinMaxFailuresPerIp, 20);
  assert.equal(snapshot.parameters.signinThrottleWindow, "15m");
  assert.equal(snapshot.parameters.otpMaxAttempts, 5);
});

test("snapshot error codes carry HTTP statuses", () => {
  assert.equal(snapshot.errorCodes.auth.WEAK_PASSWORD, 422);
  assert.equal(snapshot.errorCodes.auth.TOO_MANY_ATTEMPTS, 429);
  assert.equal(snapshot.errorCodes.otp.OTP_DELIVERY_FAILED, 502);
});

test("dead ORGANIZATION_* audit keys are not adopted", () => {
  for (const key of snapshot.auditEventTypesNotAdopted) {
    assert.ok(!snapshot.auditEventTypes.includes(key), key);
  }
});

test("books OTP capture sink exists; no books change needed", () => {
  assert.match(snapshot.otpDelivery.testCapture, /MESSAGE_SENDER_MODE=capture/);
  assert.match(snapshot.otpDelivery.conclusion, /No Khaled approval needed/);
});

test("every fix case names a divergence ID; catalogue covers plan areas", () => {
  for (const c of CASES.filter((x) => x.classification === "fix")) {
    assert.match(c.divergence, /^D-AUTH-\d+$/, c.id);
  }
  const areas = new Set(CASES.map((c) => c.area));
  for (const area of ["sign-up", "sign-in", "otp", "sessions", "password", "audit", "throttle"]) {
    assert.ok(areas.has(area), area);
  }
});

test("no target configured means no driver, not a fake green", () => {
  assert.equal(createDriver({}), null);
  assert.throws(() => createDriver({ AUTH_CHAR_TARGET: "books" }), /AUTH_CHAR_BASE_URL/);
});

test("S0 measurement: no unclassified cases, weak-password resolved as fix", () => {
  assert.equal(CASES.filter((c) => c.classification === "unclassified").length, 0);
  const weak = CASES.find((c) => c.id === "weak-password");
  assert.equal(weak.classification, "fix");
  assert.equal(weak.divergence, "D-AUTH-05");
  assert.match(snapshot.measured.result, /28\/28/);
  assert.equal(snapshot.measured.errorCodesMeasured.WEAK_PASSWORD, 422);
  assert.equal(snapshot.measured.errorCodesMeasured.SERVER_ERROR, 500);
  assert.ok(snapshot.routes.paths.some((p) => p.startsWith("POST /api/otp/verify")));
  assert.ok(snapshot.routes.paths.some((p) => p.startsWith("PATCH /api/auth/password")));
});
