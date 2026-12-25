import { describe, expect, it } from "vitest";
import { ApiError } from "./errors.js";
import { mapApiErrorToForm } from "./form-errors.js";

describe("mapApiErrorToForm", () => {
  it("maps server fieldErrors to fields, no root", () => {
    const m = mapApiErrorToForm(
      new ApiError({
        code: "VALIDATION_ERROR",
        fieldErrors: { email: { code: "invalid_format", messageKey: "email.invalid" } },
      }),
    );
    expect(m.fieldErrors.email?.messageKey).toBe("email.invalid");
    expect(m.rootError).toBeUndefined();
  });
  it("maps code to field and resetOnCode (books INVALID_CREDENTIALS shape)", () => {
    const m = mapApiErrorToForm(
      { code: "INVALID_CREDENTIALS", messageKey: "auth.invalidCredentials" },
      { resetOnCode: { INVALID_CREDENTIALS: ["password"] } },
    );
    expect(m.resetFields).toEqual(["password"]);
    expect(m.rootError?.messageKey).toBe("auth.invalidCredentials");
    const taken = mapApiErrorToForm(
      { code: "USERNAME_TAKEN", messageKey: "auth.usernameTaken" },
      { fieldErrorsByCode: { USERNAME_TAKEN: "username" } },
    );
    expect(taken.fieldErrors.username?.code).toBe("USERNAME_TAKEN");
    expect(taken.rootError).toBeUndefined();
  });
  it("unknown server fields go to root when knownFields given", () => {
    const m = mapApiErrorToForm(
      new ApiError({
        code: "VALIDATION_ERROR",
        fieldErrors: { ghost: { code: "required" } },
      }),
      { knownFields: ["email"] },
    );
    expect(m.fieldErrors).toEqual({});
    expect(m.rootError?.code).toBe("VALIDATION_ERROR");
  });
  it("non-api thrown value becomes UNKNOWN_ERROR root", () => {
    expect(mapApiErrorToForm(new Error("boom")).rootError?.code).toBe(
      "UNKNOWN_ERROR",
    );
  });
});
