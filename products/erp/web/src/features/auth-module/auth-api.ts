import { parseApiError } from "@avuny/api-client/errors";
import {
  signIn as signInRequest,
  useGetMe,
  useSendOtp,
  useSignUp,
  useVerifyOtp,
} from "../../api/index.js";
import {
  RefreshLockError,
  withRefreshLock,
} from "../../lib/refresh-lock.js";
import {
  beginIdentityReplacement,
  endIdentityReplacement,
  expireLocalSession,
  replaceSession,
} from "../../lib/session.js";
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
  OTP_INVALID: "auth.otpInvalid",
  OTP_EXPIRED: "auth.otpExpired",
  OTP_ATTEMPTS_EXCEEDED: "auth.otpAttemptsExceeded",
  OTP_RESEND_TOO_SOON: "auth.otpResendTooSoon",
  OTP_RATE_LIMITED: "auth.otpRateLimited",
  OTP_DELIVERY_FAILED: "auth.otpDeliveryFailed",
  VERIFICATION_TOKEN_INVALID: "auth.verificationExpired",
  WEAK_PASSWORD: "auth.passwordTooShort",
  UNAUTHENTICATED: "auth.sessionExpired",
};

/** Server code -> host i18n key; unknown codes use the fallback. */
export const hostAuthErrorKey = (error: unknown, fallback: string): string =>
  hostKeyByServerCode[parseApiError(error).code] ?? fallback;

/**
 * Bound on waiting for the cross-tab cookie-writer lock during
 * sign-in/sign-up: a stalled holder in another tab must not
 * queue a credential request unbounded. On expiry — and when
 * Web Locks is unavailable at all — the request never reaches
 * the server, so the failure maps to the retryable
 * `auth.networkError` key and the existing session is left
 * untouched (never expired).
 */
export const AUTH_LOCK_WAIT_TIMEOUT_MS = 15_000;

const isRefreshLockError = (error: unknown): error is RefreshLockError =>
  error instanceof RefreshLockError;

/**
 * The fetch mutator returns the unwrapped body; generated types wrap
 * it as { data, status, headers }. Accept the mutator shape first.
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

// Wire field name -> form field name (email-only UI, D-AUTH-06).
const formFieldByWireField: Record<string, keyof SignInValues> = {
  identifier: "email",
  email: "email",
  password: "password",
};

const hostFieldKey = (field: keyof SignInValues): string =>
  field === "email" ? "auth.emailInvalid" : "auth.passwordRequired";

/**
 * Install the new session, or compensate (advisory gate
 * 8219134519 finding 1): the preflight probe cannot reserve
 * storage, so the epoch write can still throw after the server
 * replaced the shared refresh cookie. Publishing nothing then
 * would leave other tabs on the old epoch holding a token
 * whose 401 refreshes with the replacement cookie. So on
 * publish failure, still inside the cookie-writer lock: revoke
 * the replacement session via sign-out (direct fetch, no
 * Authorization header, so the refresh cookie itself is the
 * credential and the cookie is deleted), then best-effort
 * publish an invalidation and clear locally. The original
 * publish error surfaces either way; no token is installed.
 * A failed credential request never reaches here, so failed
 * sign-in still invalidates nobody.
 */
const installSessionOrCompensate = async (token: string): Promise<void> => {
  try {
    replaceSession(token);
    endIdentityReplacement();
    return;
  } catch (error) {
    // One retry: a transient write failure must not cost the
    // sign-in the server already confirmed.
    try {
      replaceSession(token);
      endIdentityReplacement();
      return;
    } catch {
      // Fall through to compensation.
    }
    // Revoke the replacement session, verifying the response:
    // an attempted sign-out is not proof of revocation
    // (advisory gate 8219274385 finding 1). Bounded retries
    // inside the cookie-writer lock.
    let compensated = false;
    for (let attempt = 0; attempt < 3 && !compensated; attempt += 1) {
      try {
        const response = await fetch("/api/auth/sign-out", {
          method: "POST",
          credentials: "same-origin",
          headers: { "x-requested-with": "XMLHttpRequest" },
        });
        compensated = response.ok;
      } catch {
        compensated = false;
      }
    }
    const published = expireLocalSession();
    if (compensated || published) {
      // Replacement credential revoked, or an invalidation
      // epoch published: other tabs are safe, clear the marker.
      endIdentityReplacement();
    }
    // Otherwise leave the pending marker: other tabs stay
    // fail-closed for refresh until it expires, instead of
    // refreshing with the replacement cookie under the old
    // epoch. Residual after expiry is named in the PR body.
    throw error;
  }
};

/**
 * Run a credential request under the pending marker: begin
 * before the server can replace the shared cookie, clear on
 * credential failure (failed sign-in invalidates nobody), and
 * let install/compensation decide clearing on success.
 */
const runCredentialRequest = async <T>(
  request: () => Promise<T>,
  extractToken: (result: T) => unknown,
): Promise<T> => {
  beginIdentityReplacement();
  let result: T;
  try {
    result = await request();
  } catch (error) {
    endIdentityReplacement();
    throw error;
  }
  const token = extractToken(result);
  if (typeof token === "string" && token) {
    await installSessionOrCompensate(token);
  } else {
    endIdentityReplacement();
  }
  return result;
};

export const signIn = async (
  values: SignInValues,
): Promise<SignInResult> => {
  try {
    // Serialize with refresh under one origin-wide lock: both set
    // the refresh cookie, and a delayed refresh response must not
    // overwrite a newer sign-in cookie (gate 8202614036).
    const response = await withRefreshLock(async () => {
      // Probe only: if the epoch cannot be published after a
      // successful sign-in, do not let the server replace the
      // shared cookie at all. The epoch itself publishes after
      // the server confirms success (below), so a failed sign-in
      // never invalidates other tabs (gate 8205178719 finding 2).
      return runCredentialRequest(
        () =>
          signInRequest({
            identifier: values.email,
            password: values.password,
          }),
        (result) =>
          (
            ("accessToken" in result ? result : result.data) as {
              accessToken?: unknown;
            }
          ).accessToken,
      );
    }, undefined, { waitTimeoutMs: AUTH_LOCK_WAIT_TIMEOUT_MS });
    // The fetch mutator returns the unwrapped body; the generated
    // type wraps it as { data, status }. Accept the mutator shape
    // first, fall back to the generated wrapper.
    const body = (
      "accessToken" in response ? response : response.data
    ) as { accessToken?: unknown };
    if (typeof body.accessToken !== "string" || !body.accessToken) {
      return { ok: false, code: "auth.signInFailed" };
    }
    return { ok: true };
  } catch (error) {
    // Lock unavailable / acquisition timeout: the credential
    // request never ran, so this is retryable and the current
    // session (if any) is preserved, not expired.
    if (isRefreshLockError(error)) {
      return { ok: false, code: "auth.networkError" };
    }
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

// Sign-up with OTP (issue #83): generated hooks live behind this
// boundary only; the form consumes normalised results and host i18n
// keys, never wire shapes or the server `msg`. challengeId and the
// verification token stay in component memory only (never stored);
// the access token goes to session.ts memory on success.
export type SendOtpResult =
  | { ok: true; challengeId: string; resendAvailableAt: string }
  | { ok: false; code: string };

export type VerifyOtpResult =
  | { ok: true; verificationToken: string }
  | { ok: false; code: string };

export type SignUpResult =
  | { ok: true; identityId: string; sessionId: string }
  | { ok: false; code: string };

export const useSendOtpCode = () => {
  const mutation = useSendOtp();
  return {
    isPending: mutation.isPending,
    sendOtpCode: async (email: string): Promise<SendOtpResult> => {
      try {
        const response = await mutation.mutateAsync({
          data: { identifier: email },
        });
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
    },
  };
};

export const useVerifyOtpCode = () => {
  const mutation = useVerifyOtp();
  return {
    isPending: mutation.isPending,
    verifyOtpCode: async (
      challengeId: string,
      code: string,
    ): Promise<VerifyOtpResult> => {
      try {
        const response = await mutation.mutateAsync({
          data: { challengeId, code },
        });
        const body = unwrapBody<{ verificationToken?: unknown }>(response);
        if (
          typeof body.verificationToken !== "string" ||
          !body.verificationToken
        ) {
          return { ok: false, code: "auth.signUpFailed" };
        }
        return { ok: true, verificationToken: body.verificationToken };
      } catch (error) {
        return { ok: false, code: hostAuthErrorKey(error, "auth.signUpFailed") };
      }
    },
  };
};

export const useSignUpWithOtp = () => {
  const mutation = useSignUp();
  return {
    isPending: mutation.isPending,
    signUpWithOtp: async (input: {
      email: string;
      password: string;
      verificationToken: string;
    }): Promise<SignUpResult> => {
      try {
        const response = await withRefreshLock(async () => {
          // Same ordering as sign-in: probe before, publish the
          // epoch only after the server confirms success, inside
          // the cookie-writer lock.
          return runCredentialRequest(
            () =>
              mutation.mutateAsync({
                data: {
                  identifier: input.email,
                  password: input.password,
                  verificationToken: input.verificationToken,
                },
              }),
            (result) =>
              unwrapBody<{ accessToken?: unknown }>(result).accessToken,
          );
        }, undefined, { waitTimeoutMs: AUTH_LOCK_WAIT_TIMEOUT_MS });
        const body = unwrapBody<{
          accessToken?: unknown;
          identityId?: unknown;
          sessionId?: unknown;
        }>(response);
        if (
          typeof body.accessToken !== "string" || !body.accessToken ||
          typeof body.identityId !== "string" ||
          typeof body.sessionId !== "string"
        ) {
          return { ok: false, code: "auth.signUpFailed" };
        }
        return {
          ok: true,
          identityId: body.identityId,
          sessionId: body.sessionId,
        };
      } catch (error) {
        // Same lock contract as sign-in: retryable, session
        // preserved, request never reached the server.
        if (isRefreshLockError(error)) {
          return { ok: false, code: "auth.networkError" };
        }
        return { ok: false, code: hostAuthErrorKey(error, "auth.signUpFailed") };
      }
    },
  };
};

export interface CurrentIdentity {
  identityId: string;
  sessionId: string;
}

/** Signed-in landing identity from GET /auth/me (session proof). */
export const useCurrentIdentity = () => {
  const query = useGetMe({
    query: {
      select: (response) =>
        unwrapBody<CurrentIdentity>(response),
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
