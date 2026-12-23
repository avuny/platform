import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  activeOtpIndex,
  applyOtpChange,
  isOtpComplete,
  otpSlots,
  sanitizeOtpValue,
} from "./otp-logic";

// Issue #83 (030 UI dependency): mobile OTP entry for erp/mobile.
// Books mobile has no OTP implementation (scaffold only, audited
// 2026-12-23 at books 8342c93e); the books-first source is the web
// OtpField (packages/ui blocks/form/fields/otp-field.tsx over
// input-otp): digits only, length from OTP_CODE_LENGTH (6),
// autoComplete one-time-code, onComplete auto-submit, disabled and
// error states. These tests characterise that contract for mobile.
describe("otp block logic", () => {
  it("keeps digits only and caps at length (paste-safe)", () => {
    expect(sanitizeOtpValue("12a34", 6)).toBe("1234");
    expect(sanitizeOtpValue("12345678", 6)).toBe("123456");
    expect(sanitizeOtpValue(" 1 2-3 ", 6)).toBe("123");
    expect(sanitizeOtpValue("", 6)).toBe("");
  });

  it("normalises Arabic-Indic digits to the ASCII code the server issued", () => {
    // Named divergence from books web (REGEXP_ONLY_DIGITS is ASCII
    // only): an Arabic keyboard can produce these digits, and the
    // auth contract code is ASCII ^\d+$; normalising is never worse.
    expect(sanitizeOtpValue("١٢٣٤٥٦", 6)).toBe("123456");
    expect(sanitizeOtpValue("۱۲۳", 6)).toBe("123");
  });

  it("completeness is exact length", () => {
    expect(isOtpComplete("123456", 6)).toBe(true);
    expect(isOtpComplete("12345", 6)).toBe(false);
    expect(isOtpComplete("", 6)).toBe(false);
  });

  it("slots render one cell per digit, empty string when unfilled", () => {
    expect(otpSlots("123", 6)).toEqual(["1", "2", "3", "", "", ""]);
    expect(otpSlots("", 4)).toEqual(["", "", "", ""]);
  });

  it("active slot is the next empty cell, clamped to the last", () => {
    expect(activeOtpIndex("", 6)).toBe(0);
    expect(activeOtpIndex("123", 6)).toBe(3);
    expect(activeOtpIndex("123456", 6)).toBe(5);
  });

  it("applyOtpChange fires completion once per newly completed value", () => {
    // Typing the last digit completes (books auto-submit onComplete).
    expect(applyOtpChange("12345", "123456", 6)).toEqual({
      value: "123456",
      completed: true,
    });
    // Pasting the whole code completes in one change.
    expect(applyOtpChange("", "123456", 6)).toEqual({
      value: "123456",
      completed: true,
    });
    // Extra digit past full does not re-fire.
    expect(applyOtpChange("123456", "1234567", 6)).toEqual({
      value: "123456",
      completed: false,
    });
    // Deleting then retyping the last digit completes again.
    expect(applyOtpChange("123456", "12345", 6).completed).toBe(false);
    expect(applyOtpChange("12345", "123459", 6).completed).toBe(true);
    // Non-digits never complete.
    expect(applyOtpChange("12345", "12345a", 6)).toEqual({
      value: "12345",
      completed: false,
    });
  });

  it("is exported as ./blocks/* so hosts never import primitives", () => {
    const pkg = JSON.parse(
      readFileSync(join(__dirname, "../../package.json"), "utf8"),
    ) as { exports: Record<string, string> };
    expect(pkg.exports["./blocks/*"]).toBe("./src/blocks/*.tsx");
  });

  it("carries no i18n, API, auth or navigation imports", () => {
    const src = readFileSync(join(__dirname, "otp.tsx"), "utf8");
    expect(src).not.toMatch(/react-i18next|expo-router|@tanstack|api-client|fetch\(/);
    expect(src).not.toMatch(/nativewind|cssInterop/);
  });

  it("wires one-time-code autofill and a numeric keyboard", () => {
    const src = readFileSync(join(__dirname, "otp.tsx"), "utf8");
    expect(src).toContain('autoComplete="one-time-code"');
    expect(src).toContain('textContentType="oneTimeCode"');
    expect(src).toContain('keyboardType="number-pad"');
  });
});
