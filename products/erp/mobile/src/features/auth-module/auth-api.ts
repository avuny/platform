import type { SignInValues } from "./sign-in-schema";

// Named stub adapter. Swap blocked on mobile-side prerequisites
// (#36): no generated client/orval config for this surface and no
// api origin config; web swapped behind its auth-api.ts after the
// #50 kit merged. Until then sign-in reports not-configured
// instead of pretending to authenticate; the SignInResult shape
// already matches the web adapter so the screen will not change.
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
