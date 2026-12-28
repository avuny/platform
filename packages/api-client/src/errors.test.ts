import { describe, expect, it } from "vitest";
import { ApiError, parseApiError } from "./errors.js";

describe("parseApiError", () => {
  it("auth wire shape: code + messageKey, msg never parsed", () => {
    const err = parseApiError(
      { error: "INVALID_CREDENTIALS", messageKey: "auth:errors.INVALID_CREDENTIALS", msg: "x" },
      401,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("INVALID_CREDENTIALS");
    expect(err.messageKey).toBe("auth:errors.INVALID_CREDENTIALS");
    expect(err.status).toBe(401);
  });

  it("validation shape maps issue paths to fieldErrors, first per field", () => {
    const err = parseApiError({
      success: false, type: "validation", code: "VALIDATION_ERROR", message: "bad",
      errors: [
        { path: ["identifier"], code: "too_small", message: "required" },
        { path: ["identifier"], code: "invalid_format", message: "email" },
        { path: ["items", 0, "qty"], code: "too_small", message: "min" },
      ],
    }, 422);
    expect(err.code).toBe("VALIDATION_ERROR");
    expect(err.fieldErrors).toEqual({
      identifier: { code: "too_small", messageKey: undefined },
      "items.0.qty": { code: "too_small", messageKey: undefined },
    });
  });

  it("kit shape with fieldErrors record", () => {
    const err = parseApiError({
      code: "CONFLICT", messageKey: "erp:errors.CONFLICT",
      fieldErrors: { sku: "DUPLICATE", name: { code: "TAKEN", messageKey: "erp:errors.TAKEN" } },
    });
    expect(err.fieldErrors?.sku.code).toBe("DUPLICATE");
    expect(err.fieldErrors?.name.messageKey).toBe("erp:errors.TAKEN");
  });

  it("unknown values never throw and carry no invented message", () => {
    expect(parseApiError(null).code).toBe("UNKNOWN_ERROR");
    expect(parseApiError("boom", 500).status).toBe(500);
    const same = new ApiError({ code: "X" });
    expect(parseApiError(same)).toBe(same);
    expect(same.messageKey).toBe("X");
  });

  it("hostile field names survive parsing as own properties", () => {
    const fromRecord = parseApiError(
      JSON.parse(
        '{"code":"VALIDATION_ERROR","fieldErrors":{"__proto__":"BAD","constructor":"BAD2"}}',
      ) as unknown,
    );
    expect(Object.keys(fromRecord.fieldErrors ?? {}).sort()).toEqual([
      "__proto__",
      "constructor",
    ]);
    expect(fromRecord.fieldErrors?.["__proto__"]?.code).toBe("BAD");
    expect(Object.getPrototypeOf(fromRecord.fieldErrors)).toBe(
      Object.prototype,
    );

    const fromValidation = parseApiError({
      code: "VALIDATION_ERROR",
      errors: [
        { path: ["__proto__"], code: "bad", message: "x" },
        { path: ["__proto__"], code: "second", message: "y" },
        { path: ["constructor"], code: "bad2", message: "z" },
      ],
    });
    // First per field still wins, including for hostile names.
    expect(fromValidation.fieldErrors?.["__proto__"]?.code).toBe("bad");
    expect(fromValidation.fieldErrors?.["constructor"]?.code).toBe("bad2");
    expect(Object.keys(fromValidation.fieldErrors ?? {})).toHaveLength(2);
  });
});
