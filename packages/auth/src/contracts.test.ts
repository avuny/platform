import { describe, expect, it } from "vitest";
import * as contracts from "./contracts.js";
import { authPolicy } from "./rules.js";
import { AuthErrorCode, authErrorMessageKey } from "./contracts.js";

// Khaled 2026-12-22: contracts carry codes + stable message keys
// only; translations belong to i18n/intl catalogues, never here.
describe("auth contracts message keys", () => {
  it("every error code has a stable auth:errors.* message key", () => {
    for (const code of Object.values(AuthErrorCode)) {
      expect(authErrorMessageKey[code]).toBe(`auth:errors.${code}`);
    }
    expect(Object.keys(authErrorMessageKey).sort()).toEqual(
      Object.values(AuthErrorCode).sort(),
    );
  });

  it("exports no en/ar translation catalogue", () => {
    expect(contracts).not.toHaveProperty("authErrorMessages");
    for (const value of Object.values(contracts)) {
      if (value && typeof value === "object") {
        expect(value).not.toHaveProperty("en");
        expect(value).not.toHaveProperty("ar");
      }
    }
  });
});

// S3 account management shapes. Each case names the books behaviour it
// pins: the change-password body (books ChangePasswordBodySchema), the
// session row and list (books SessionItemSchema /
// SessionsListResponseSchema), and the revoke path param.
describe("S3 account-management contracts", () => {
  it("takes a change-password body with a current password and a policy-length new one", () => {
    expect(
      contracts.changePasswordRequestSchema.safeParse({
        currentPassword: "old-password-9",
        newPassword: "new-password-9",
      }).success,
    ).toBe(true);
  });

  it("refuses a change-password body with no current password", () => {
    // min(1): books refuses an empty currentPassword at the edge rather
    // than letting the service compare against nothing.
    expect(
      contracts.changePasswordRequestSchema.safeParse({
        currentPassword: "",
        newPassword: "new-password-9",
      }).success,
    ).toBe(false);
  });

  it("refuses a new password below the policy minimum, at the boundary", () => {
    const short = "a".repeat(contracts.passwordMinLength - 1);
    const exact = "a".repeat(contracts.passwordMinLength);
    expect(
      contracts.changePasswordRequestSchema.safeParse({
        currentPassword: "old-password-9",
        newPassword: short,
      }).success,
    ).toBe(false);
    expect(
      contracts.changePasswordRequestSchema.safeParse({
        currentPassword: "old-password-9",
        newPassword: exact,
      }).success,
    ).toBe(true);
  });

  it("takes a session row with nullable device and ip, and rejects an unknown platform", () => {
    const row = {
      id: "3f0a8b6e-3a1e-4b7e-9d1f-0b7c2f4a9c11",
      platform: "web" as const,
      deviceName: null,
      ipAddress: null,
      createdAt: "2026-12-25T08:00:00.000Z",
      lastUsedAt: "2026-12-25T08:30:00.000Z",
      current: true,
    };
    expect(contracts.sessionItemSchema.safeParse(row).success).toBe(true);
    expect(
      contracts.sessionItemSchema.safeParse({ ...row, platform: "desktop" }).success,
    ).toBe(false);
  });

  it("refuses a session row with a non-uuid id or a missing current flag", () => {
    const row = {
      id: "not-a-uuid",
      platform: "mobile" as const,
      deviceName: "Pixel",
      ipAddress: "203.0.113.7",
      createdAt: "2026-12-25T08:00:00.000Z",
      lastUsedAt: "2026-12-25T08:30:00.000Z",
      current: false,
    };
    expect(contracts.sessionItemSchema.safeParse(row).success).toBe(false);
    const { current: _omitted, ...withoutCurrent } = row;
    expect(_omitted).toBe(false);
    expect(
      contracts.sessionItemSchema.safeParse({ ...withoutCurrent, id: "3f0a8b6e-3a1e-4b7e-9d1f-0b7c2f4a9c11" }).success,
    ).toBe(false);
  });

  it("answers a bare array for the sessions list, as books does", () => {
    // Books SessionsListResponseSchema is z.array(SessionItemSchema), not
    // an envelope. An envelope here would fork the auth surface.
    expect(contracts.sessionsListResponseSchema.safeParse([]).success).toBe(true);
    expect(
      contracts.sessionsListResponseSchema.safeParse({ data: [] }).success,
    ).toBe(false);
  });

  it("validates the revoke path param as a uuid", () => {
    expect(
      contracts.revokeSessionParamsSchema.safeParse({
        id: "3f0a8b6e-3a1e-4b7e-9d1f-0b7c2f4a9c11",
      }).success,
    ).toBe(true);
    expect(contracts.revokeSessionParamsSchema.safeParse({ id: "42" }).success).toBe(
      false,
    );
  });

  it("keeps the contract's password minimum equal to the service policy", () => {
    // The contract cannot import rules.ts (D-0004), so the number is
    // duplicated. This is the test that makes the duplication safe: change
    // one without the other and it fails.
    expect(contracts.passwordMinLength).toBe(authPolicy.password.minLength);
  });

  it("maps INVALID_CURRENT_PASSWORD to 403, as books does", () => {
    // The one code S3 had to add: books answers 403 for a wrong current
    // password on PATCH /auth/password.
    expect(contracts.AuthErrorCode.INVALID_CURRENT_PASSWORD).toBe(
      "INVALID_CURRENT_PASSWORD",
    );
    expect(
      contracts.authErrorHttpStatus[contracts.AuthErrorCode.INVALID_CURRENT_PASSWORD],
    ).toBe(403);
    expect(
      contracts.authErrorMessageKey[contracts.AuthErrorCode.INVALID_CURRENT_PASSWORD],
    ).toBe("auth:errors.INVALID_CURRENT_PASSWORD");
  });
});
