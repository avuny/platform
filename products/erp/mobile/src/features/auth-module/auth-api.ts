import { parseApiError } from "@avuny/api-client/errors";
import { signIn as signInRequest } from "../../api/index";
import { getApiOrigin } from "../../lib/api-mutator";
import { saveSession } from "../../lib/session";
import type { SignInValues } from "./sign-in-schema";

// The one *-api.ts boundary for auth (#36 mobile auth swap on
// the #50 kit, mirroring the erp/web adapter): only this module
// imports the Orval-generated client; screens consume the
// normalised SignInResult and never see the generated client or
// the wire shapes. Server errors carry code + messageKey in the
// api catalogue namespace (`auth:errors.*`); the host i18n keys
// below are this surface's own copy, mapped here so the kit/form
// layer stays key-only. Mobile is body-token (no cookies):
// access + refresh tokens persist via session.ts SecureStore.
// Origin unset (EXPO_PUBLIC_API_ORIGIN, coordinator ruling
// 2026-12-23) keeps the honest auth.notConfigured result.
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
  REQUEST_TIMEOUT: "auth.requestTimeout",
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
  if (!getApiOrigin()) return { ok: false, code: "auth.notConfigured" };
  try {
    const response = await signInRequest({
      identifier: values.email,
      password: values.password,
    });
    // The fetch mutator returns the unwrapped body; the generated
    // type wraps it as { data, status }. Accept the mutator shape
    // first, fall back to the generated wrapper (web precedent).
    const body = (
      "accessToken" in response ? response : response.data
    ) as { accessToken?: unknown; refreshToken?: unknown };
    if (
      typeof body.accessToken !== "string" ||
      !body.accessToken ||
      typeof body.refreshToken !== "string" ||
      !body.refreshToken
    ) {
      // Body-token session needs both tokens; fail closed rather
      // than persisting a half session.
      return { ok: false, code: "auth.signInFailed" };
    }
    await saveSession({
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
    });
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
