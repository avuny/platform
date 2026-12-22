import { describe, expect, it } from "vitest";
import * as contracts from "./contracts.js";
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
