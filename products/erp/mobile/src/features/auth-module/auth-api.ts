import { parseApiError } from "@avuny/api-client/errors";
import {
  sendOtp as sendOtpRequest,
  signIn as signInRequest,
  signUp as signUpRequest,
  useGetMe,
  verifyOtp as verifyOtpRequest,
} from "../../api/index";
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
  OTP_INVALID: "auth.otpInvalid",
  OTP_EXPIRED: "auth.otpExpired",
  OTP_ATTEMPTS_EXCEEDED: "auth.otpAttemptsExceeded",
  OTP_RESEND_TOO_SOON: "auth.otpResendTooSoon",
  OTP_RATE_LIMITED: "auth.otpRateLimited",
  OTP_DELIVERY_FAILED: "auth.otpDeliveryFailed",
  VERIFICATION_TOKEN_INVALID: "auth.verificationExpired",
  // D-AUTH-05: weak password is a 422 WEAK_PASSWORD before any proof
  // is consumed; the host copy carries {min} (errorMessageValues).
  WEAK_PASSWORD: "auth.passwordTooShort",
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

// Sign-up with OTP (issue #83 AC2): email -> sendOtp -> code ->
// verifyOtp -> password -> signUp, the erp/web sequence. challengeId
// and the verification token stay in screen memory only (never
// stored); a verified challenge cannot verify again or re-issue a
// proof (D-AUTH-07), so a spent/expired proof answers
// VERIFICATION_TOKEN_INVALID and the screen restarts at email.
// Mobile is body-token: sign-up persists access + refresh via
// session.ts SecureStore and fails closed without both, exactly
// like sign-in (the generated model marks refreshToken optional;
// web ignores it because its refresh is an httpOnly cookie).
export type SendOtpResult =
  | { ok: true; challengeId: string; resendAvailableAt: string }
  | { ok: false; code: string };

export type VerifyOtpResult =
  | { ok: true; verificationToken: string }
  | { ok: false; code: string };

export type SignUpResult =
  | { ok: true; identityId: string; sessionId: string }
  | { ok: false; code: string };

/** Server code -> host i18n key; unknown codes use the fallback. */
const hostAuthErrorKey = (error: unknown, fallback: string): string =>
  hostKeyByServerCode[parseApiError(error).code] ?? fallback;

/**
 * The fetch mutator returns the unwrapped body; generated types wrap
 * it as { data, status }. Accept the mutator shape first (web
 * precedent in erp/web auth-api.ts unwrapBody).
 */
const unwrapBody = <T>(response: unknown): T => {
  const record = response as Record<string, unknown>;
  const data = record.data;
  return (
    data && typeof data === "object" && !("challengeId" in record) &&
    !("verificationToken" in record) && !("accessToken" in record) &&
    !("identityId" in record)
      ? data
      : record
  ) as T;
};

export const sendOtpCode = async (email: string): Promise<SendOtpResult> => {
  if (!getApiOrigin()) return { ok: false, code: "auth.notConfigured" };
  try {
    const response = await sendOtpRequest({ identifier: email });
    const body = unwrapBody<{
      challengeId?: unknown;
      resendAvailableAt?: unknown;
    }>(response);
    if (typeof body.challengeId !== "string" || !body.challengeId) {
      return { ok: false, code: "auth.signUpFailed" };
    }
    return {
      ok: true,
      challengeId: body.challengeId,
      resendAvailableAt:
        typeof body.resendAvailableAt === "string"
          ? body.resendAvailableAt
          : "",
    };
  } catch (error) {
    return { ok: false, code: hostAuthErrorKey(error, "auth.signUpFailed") };
  }
};

export const verifyOtpCode = async (
  challengeId: string,
  code: string,
): Promise<VerifyOtpResult> => {
  if (!getApiOrigin()) return { ok: false, code: "auth.notConfigured" };
  try {
    const response = await verifyOtpRequest({ challengeId, code });
    const body = unwrapBody<{ verificationToken?: unknown }>(response);
    if (
      typeof body.verificationToken !== "string" ||
      !body.verificationToken
    ) {
      return { ok: false, code: "auth.signUpFailed" };
    }
    return { ok: true, verificationToken: body.verificationToken };
  } catch (error) {
    // Wrong/expired/exhausted code: translated messageKey error via
    // the host key; the screen stays on the code step.
    return { ok: false, code: hostAuthErrorKey(error, "auth.signUpFailed") };
  }
};

export const signUpWithOtp = async (input: {
  email: string;
  password: string;
  verificationToken: string;
}): Promise<SignUpResult> => {
  if (!getApiOrigin()) return { ok: false, code: "auth.notConfigured" };
  try {
    const response = await signUpRequest({
      identifier: input.email,
      password: input.password,
      verificationToken: input.verificationToken,
    });
    const body = unwrapBody<{
      accessToken?: unknown;
      identityId?: unknown;
      refreshToken?: unknown;
      sessionId?: unknown;
    }>(response);
    if (
      typeof body.accessToken !== "string" || !body.accessToken ||
      typeof body.refreshToken !== "string" || !body.refreshToken ||
      typeof body.identityId !== "string" ||
      typeof body.sessionId !== "string"
    ) {
      // Body-token session needs both tokens; fail closed rather
      // than persisting a half session (sign-in precedent).
      return { ok: false, code: "auth.signUpFailed" };
    }
    await saveSession({
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
    });
    return { ok: true, identityId: body.identityId, sessionId: body.sessionId };
  } catch (error) {
    return { ok: false, code: hostAuthErrorKey(error, "auth.signUpFailed") };
  }
};

export interface CurrentIdentity {
  identityId: string;
  sessionId: string;
}

/**
 * Signed-in landing identity from GET /auth/me (session proof,
 * issue #83 criterion 4 / #447 criterion 3), mirroring erp/web
 * useCurrentIdentity: the access token rides the mutator's
 * SecureStore cache, so a rendered identity proves the api
 * accepted the session sign-up minted — token presence alone
 * never counts.
 */
export const useCurrentIdentity = () => {
  const query = useGetMe({
    query: {
      select: (response) => unwrapBody<CurrentIdentity>(response),
    },
  });
  return {
    identity: query.data ?? null,
    isPending: query.isPending,
    isError: query.isError,
    errorKey: query.isError
      ? hostAuthErrorKey(query.error, "auth.sessionExpired")
      : null,
  };
};
