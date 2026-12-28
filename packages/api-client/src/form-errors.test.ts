import { describe, expect, it } from "vitest";
import { mapApiErrorToForm } from "./form-errors.js";

describe("mapApiErrorToForm", () => {
  it("maps server field errors, else root, with resetFields copied", () => {
    const mapping = mapApiErrorToForm(
      {
        code: "VALIDATION_ERROR",
        messageKey: "erp:errors.VALIDATION_ERROR",
        fieldErrors: { sku: "DUPLICATE" },
      },
      { resetOnCode: { VALIDATION_ERROR: ["sku"] } },
    );
    expect(mapping.fieldErrors.sku.code).toBe("DUPLICATE");
    expect(mapping.rootError).toBeUndefined();
    expect(mapping.resetFields).toEqual(["sku"]);

    const root = mapApiErrorToForm({ code: "CONFLICT" });
    expect(root.fieldErrors).toEqual({});
    expect(root.rootError?.code).toBe("CONFLICT");
  });

  it("unknown fields go to root when knownFields is given", () => {
    const mapping = mapApiErrorToForm(
      { code: "VALIDATION_ERROR", fieldErrors: { ghost: "BAD", sku: "DUPLICATE" } },
      { knownFields: ["sku"] },
    );
    expect(Object.keys(mapping.fieldErrors)).toEqual(["sku"]);
    expect(mapping.rootError?.code).toBe("VALIDATION_ERROR");
  });

  it("hostile field names survive as own properties, prototype intact", () => {
    const wire = JSON.parse(
      '{"code":"VALIDATION_ERROR","fieldErrors":{"__proto__":"BAD","constructor":"BAD2","prototype":"BAD3"}}',
    ) as unknown;
    const mapping = mapApiErrorToForm(wire);
    expect(Object.keys(mapping.fieldErrors).sort()).toEqual([
      "__proto__",
      "constructor",
      "prototype",
    ]);
    expect(Object.hasOwn(mapping.fieldErrors, "__proto__")).toBe(true);
    expect(mapping.fieldErrors["__proto__"]?.code).toBe("BAD");
    expect(mapping.fieldErrors["constructor"]?.code).toBe("BAD2");
    expect(Object.getPrototypeOf(mapping.fieldErrors)).toBe(Object.prototype);
    // A field error landed, so no root fallback is invented.
    expect(mapping.rootError).toBeUndefined();
  });

  it("code-mapped field named like a prototype member is not skipped", () => {
    const mapping = mapApiErrorToForm(
      { code: "TAKEN", messageKey: "erp:errors.TAKEN" },
      { fieldErrorsByCode: { TAKEN: "constructor" } },
    );
    expect(Object.hasOwn(mapping.fieldErrors, "constructor")).toBe(true);
    expect(mapping.fieldErrors["constructor"]?.code).toBe("TAKEN");
    expect(mapping.rootError).toBeUndefined();
  });
});
