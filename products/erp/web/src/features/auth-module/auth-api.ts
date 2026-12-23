import { parseApiError } from "@avuny/api-client/errors";
import { signIn as signInRequest } from "../../api/index.js";
import { setAccessToken } from "../../lib/session.js";
import type { SignInValues } from "./sign-in-schema.js";

// The one *-api.ts boundary for auth (#36 swap after #50 kit PR #73
// merged): only this module imports the Orval-generated client;
// screens/forms consume the normalised SignInResult and never see
// the generated client or the wire shapes. Server errors carry
// code + messageKey in the api catalogue namespace
// (`auth:errors.*`); the host i18n keys below are this surface's
// own copy, mapped here so the kit/form layer stays key-only.
// Web refresh stays an httpOnly cookie set by the api; only the
// memory-only access token is kept host-side (session.ts).
export type SignInResult =
  | { ok: true }
  | {
      ok: false;
      /** Host i18n key for the form-level error. */
      code: string;
      fieldErrors?: Partial<Record<keyof SignInValues, string>>;
    };

const hostKeyByServerCode: Record<string, string> = {
  INVALID_CREDENTIALS: "auth.invalidCredentials",
  ACCOUNT_SUSPENDED: "auth.accountSuspended",
  TOO_MANY_ATTEMPTS: "auth.tooManyAttempts",
  NETWORK_ERROR: "auth.networkError",
};

// Wire field name -> form field name (email-only UI, D-AUTH-06).
const formFieldByWireField: Record<string, keyof SignInValues> = {
  identifier: "email",
  email: "email",
  password: "password",
};

const hostFieldKey = (field: keyof SignInValues): string =>
  field === "email" ? "auth.emailInvalid" : "auth.passwordRequired";

export const signIn = async (
  values: SignInValues,
): Promise<SignInResult> => {
  try {
    const response = await signInRequest({
      identifier: values.email,
      password: values.password,
    });
    // The fetch mutator returns the unwrapped body; the generated
    // type wraps it as { data, status }. Accept the mutator shape
    // first, fall back to the generated wrapper.
    const body = (
      "accessToken" in response ? response : response.data
    ) as { accessToken?: unknown };
    if (typeof body.accessToken !== "string" || !body.accessToken) {
      return { ok: false, code: "auth.signInFailed" };
    }
    setAccessToken(body.accessToken);
    return { ok: true };
  } catch (error) {
    const apiError = parseApiError(error);
    const fieldErrors: Partial<Record<keyof SignInValues, string>> = {};
    for (const wireField of Object.keys(apiError.fieldErrors ?? {})) {
      const field = formFieldByWireField[wireField];
      if (field && !fieldErrors[field]) {
        fieldErrors[field] = hostFieldKey(field);
      }
    }
    return {
      ok: false,
      code: hostKeyByServerCode[apiError.code] ?? "auth.signInFailed",
      ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
    };
  }
};
