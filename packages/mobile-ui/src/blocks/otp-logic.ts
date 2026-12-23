/**
 * Pure OTP-entry logic for the mobile OTP block (issue #83), kept
 * React Native-free so it is testable in node vitest (sign-in-logic
 * pattern). Contract characterised from books web `OtpField`:
 * digits only, capped at `length`, completion fires on the change
 * that fills the last slot (books auto-submits there).
 */

// Arabic-Indic (U+0660–U+0669) and Extended Arabic-Indic
// (U+06F0–U+06F9) digits, as produced by Arabic keyboards. The auth
// contract code is ASCII, so normalise before the digits-only filter
// (named divergence from books web, whose pattern is ASCII-only).
const ARABIC_INDIC = /[٠-٩۰-۹]/g;

export function sanitizeOtpValue(raw: string, length: number): string {
  return raw
    .replace(ARABIC_INDIC, (digit) =>
      String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)),
    )
    .replace(/\D/g, "")
    .slice(0, length);
}

export function isOtpComplete(value: string, length: number): boolean {
  return value.length === length;
}

/** One display cell per slot; empty string when unfilled. */
export function otpSlots(value: string, length: number): string[] {
  return Array.from({ length }, (_, i) => value[i] ?? "");
}

/** Next empty cell, clamped to the last slot when complete. */
export function activeOtpIndex(value: string, length: number): number {
  return Math.min(value.length, length - 1);
}

export type OtpChange = {
  value: string;
  /** True only on the change that newly completes the code. */
  completed: boolean;
};

export function applyOtpChange(
  previous: string,
  raw: string,
  length: number,
): OtpChange {
  const value = sanitizeOtpValue(raw, length);
  return {
    value,
    completed: isOtpComplete(value, length) && value !== previous,
  };
}
