import type { SignInValues } from "./sign-in-schema.js";

// Named stub adapter. Swap: generated erp/api client (orval) behind
// this *-api.ts boundary only, consuming @avuny/auth/contracts, once
// #26 (auth) and the erp/api OpenAPI merge. Until then sign-in
// reports not-configured instead of pretending to authenticate.
// Server field errors map onto form fields (books pattern); the
// shape below is the contract this module already honours.
export type SignInResult =
  | { ok: true }
  | {
      ok: false;
      code: "auth.notConfigured" | "auth.invalidCredentials";
      fieldErrors?: Partial<Record<keyof SignInValues, string>>;
    };

export const signIn = async (
  values: SignInValues,
): Promise<SignInResult> => {
  void values;
  return { ok: false, code: "auth.notConfigured" };
};
