import type {
  SendOtpResult,
  SignUpResult,
  VerifyOtpResult,
} from "./auth-api";
import {
  signUpCodeSchema,
  signUpEmailSchema,
  signUpPasswordSchema,
} from "./sign-up-schema";

// Sign-up host wiring (issue #83 AC2), mirroring the erp/web
// sign-up-form sequence: email -> code -> password. Pure state
// transitions + adapter calls behind a deps seam so the wiring is
// testable in node vitest (no RN runtime in this host's suite);
// the screen holds this state, renders the mobile-ui block and
// translates errorKey/noticeKey with host i18n. Errors are host
// i18n keys only, never server copy (auth-api maps server codes).
// challengeId and the verification token live in this state —
// screen memory only, never stored; a spent/expired proof
// (auth.verificationExpired) restarts at email with secrets
// cleared, because a verified challenge cannot re-issue a proof
// (D-AUTH-07). Features never navigate: submit reports signedUp
// and the route decides.
export type SignUpStep = "email" | "code" | "password";

export type SignUpFlowState = {
  step: SignUpStep;
  email: string;
  code: string;
  password: string;
  challengeId: string | null;
  verificationToken: string | null;
  /** Host i18n key, translated by the screen. */
  errorKey: string | null;
  /** Host i18n key, translated by the screen. */
  noticeKey: string | null;
  isPending: boolean;
  isResendPending: boolean;
};

export const initialSignUpFlowState: SignUpFlowState = {
  step: "email",
  email: "",
  code: "",
  password: "",
  challengeId: null,
  verificationToken: null,
  errorKey: null,
  noticeKey: null,
  isPending: false,
  isResendPending: false,
};

export type SignUpFlowDeps = {
  sendOtpCode: (email: string) => Promise<SendOtpResult>;
  verifyOtpCode: (
    challengeId: string,
    code: string,
  ) => Promise<VerifyOtpResult>;
  signUpWithOtp: (input: {
    email: string;
    password: string;
    verificationToken: string;
  }) => Promise<SignUpResult>;
};

export const signUpTotalSteps = 3;

export const signUpStepNumber = (step: SignUpStep): number =>
  step === "email" ? 1 : step === "code" ? 2 : 3;

const firstIssueKey = (
  result: { success: false; error: { issues: { message: string }[] } },
  fallback: string,
): string => result.error.issues[0]?.message ?? fallback;

/** Back to email with proof state cleared; the address is kept. */
const restartAtEmail = (
  state: SignUpFlowState,
  errorKey: string | null,
): SignUpFlowState => ({
  ...state,
  step: "email",
  code: "",
  password: "",
  challengeId: null,
  verificationToken: null,
  errorKey,
  noticeKey: null,
  isPending: false,
  isResendPending: false,
});

export const changeSignUpEmail = (
  state: SignUpFlowState,
): SignUpFlowState => restartAtEmail(state, null);

export const submitSignUpStep = async (
  state: SignUpFlowState,
  deps: SignUpFlowDeps,
): Promise<{ state: SignUpFlowState; signedUp: boolean }> => {
  // Double-submit guard: the block disables submit while pending,
  // and auto-submit on code completion can race a manual tap.
  if (state.isPending || state.isResendPending) return { state, signedUp: false };

  if (state.step === "email") {
    const parsed = signUpEmailSchema.safeParse({ email: state.email });
    if (!parsed.success) {
      return {
        state: {
          ...state,
          errorKey: firstIssueKey(parsed, "auth.emailInvalid"),
          noticeKey: null,
        },
        signedUp: false,
      };
    }
    const result = await deps.sendOtpCode(parsed.data.email);
    if (!result.ok) {
      return {
        state: { ...state, errorKey: result.code, noticeKey: null },
        signedUp: false,
      };
    }
    return {
      state: {
        ...state,
        step: "code",
        email: parsed.data.email,
        code: "",
        challengeId: result.challengeId,
        verificationToken: null,
        errorKey: null,
        noticeKey: null,
      },
      signedUp: false,
    };
  }

  if (state.step === "code") {
    const parsed = signUpCodeSchema.safeParse({ code: state.code });
    if (!parsed.success) {
      return {
        state: {
          ...state,
          errorKey: firstIssueKey(parsed, "auth.codeInvalid"),
          noticeKey: null,
        },
        signedUp: false,
      };
    }
    if (!state.challengeId) {
      return {
        state: restartAtEmail(state, "auth.verificationExpired"),
        signedUp: false,
      };
    }
    const result = await deps.verifyOtpCode(
      state.challengeId,
      parsed.data.code,
    );
    if (!result.ok) {
      // Wrong/expired/exhausted code: stay on the step, clear the
      // entered code so the OTP slots reset (erp/web pattern).
      return {
        state: { ...state, code: "", errorKey: result.code, noticeKey: null },
        signedUp: false,
      };
    }
    return {
      state: {
        ...state,
        step: "password",
        password: "",
        verificationToken: result.verificationToken,
        errorKey: null,
        noticeKey: null,
      },
      signedUp: false,
    };
  }

  const parsed = signUpPasswordSchema.safeParse({
    password: state.password,
  });
  if (!parsed.success) {
    return {
      state: {
        ...state,
        errorKey: firstIssueKey(parsed, "auth.passwordRequired"),
        noticeKey: null,
      },
      signedUp: false,
    };
  }
  if (!state.verificationToken) {
    return {
      state: restartAtEmail(state, "auth.verificationExpired"),
      signedUp: false,
    };
  }
  const result = await deps.signUpWithOtp({
    email: state.email,
    password: parsed.data.password,
    verificationToken: state.verificationToken,
  });
  if (!result.ok) {
    if (result.code === "auth.verificationExpired") {
      return { state: restartAtEmail(state, result.code), signedUp: false };
    }
    return {
      state: { ...state, errorKey: result.code, noticeKey: null },
      signedUp: false,
    };
  }
  return {
    state: { ...state, errorKey: null, noticeKey: null },
    signedUp: true,
  };
};

/** Code step only: fresh code for the same email, new challenge. */
export const resendSignUpCode = async (
  state: SignUpFlowState,
  deps: SignUpFlowDeps,
): Promise<SignUpFlowState> => {
  if (state.isPending || state.isResendPending || state.step !== "code") {
    return state;
  }
  const result = await deps.sendOtpCode(state.email);
  if (!result.ok) {
    return {
      ...state,
      errorKey: result.code,
      noticeKey: null,
      isResendPending: false,
    };
  }
  return {
    ...state,
    code: "",
    challengeId: result.challengeId,
    errorKey: null,
    noticeKey: "auth.codeResent",
    isResendPending: false,
  };
};

/**
 * Apply a settled resend to the *current* screen state (gate R1,
 * PR #440): a resend that resolves after the user changed email /
 * step / challenge must not restore the captured snapshot over the
 * new state. A failed resend keeps a code typed while it was in
 * flight; a successful one clears it (new challenge, old code dead).
 */
export const applyResendResult = (
  current: SignUpFlowState,
  startedFrom: SignUpFlowState,
  result: SignUpFlowState,
): SignUpFlowState => {
  if (
    current.step !== startedFrom.step ||
    current.email !== startedFrom.email ||
    current.challengeId !== startedFrom.challengeId
  ) {
    return current;
  }
  if (result.errorKey && current.code !== startedFrom.code) {
    return { ...result, code: current.code };
  }
  return result;
};
