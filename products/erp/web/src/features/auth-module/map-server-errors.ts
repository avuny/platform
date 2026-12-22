import type { SignInResult } from "./auth-api.js";
import type { SignInValues } from "./sign-in-schema.js";

// Inline errors first (frontend-standards §2): field errors go on
// fields, the form-level code is the fallback message key.
export interface MappedSignInError {
  formErrorKey: string;
  fieldErrors: Partial<Record<keyof SignInValues, string>>;
}

export const mapSignInError = (
  result: Extract<SignInResult, { ok: false }>,
): MappedSignInError => ({
  formErrorKey: result.code,
  fieldErrors: result.fieldErrors ?? {},
});
