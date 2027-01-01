import { describe, expect, it, vi } from "vitest";
import {
  applyResendResult,
  changeSignUpEmail,
  initialSignUpFlowState,
  resendSignUpCode,
  signUpStepNumber,
  signUpTotalSteps,
  submitSignUpStep,
  type SignUpFlowDeps,
  type SignUpFlowState,
} from "./sign-up-flow";

// Host wiring for the sign-up screen (issue #83): the flow owns
// step transitions email -> code -> password against the auth-api
// adapter results (mocked here at the deps seam, adapter mapping
// itself is proven in sign-up.test.ts). Errors are host i18n keys
// only, never server copy; challengeId / verification token live
// in flow state (screen memory) and are cleared when spent.
const email = "you@company.com";

const deps = (overrides: Partial<SignUpFlowDeps> = {}): SignUpFlowDeps => ({
  sendOtpCode: vi.fn(async () => ({
    ok: true as const,
    challengeId: "challenge-1",
    resendAvailableAt: "2027-01-01T00:00:30Z",
  })),
  verifyOtpCode: vi.fn(async () => ({
    ok: true as const,
    verificationToken: "proof-1",
  })),
  signUpWithOtp: vi.fn(async () => ({
    ok: true as const,
    identityId: "id-1",
    sessionId: "session-1",
  })),
  ...overrides,
});

const atCodeStep = async (d: SignUpFlowDeps): Promise<SignUpFlowState> => {
  const { state } = await submitSignUpStep(
    { ...initialSignUpFlowState, email },
    d,
  );
  return state;
};

describe("sign-up flow (email -> code -> password)", () => {
  it("numbers the steps for the step label", () => {
    expect(signUpTotalSteps).toBe(3);
    expect(signUpStepNumber("email")).toBe(1);
    expect(signUpStepNumber("code")).toBe(2);
    expect(signUpStepNumber("password")).toBe(3);
  });

  it("validates the email step with host keys and never calls the adapter", async () => {
    const d = deps();
    const { state, signedUp } = await submitSignUpStep(
      { ...initialSignUpFlowState, email: "khaled" },
      d,
    );
    expect(signedUp).toBe(false);
    expect(state.step).toBe("email");
    expect(state.errorKey).toBe("auth.emailInvalid");
    expect(state.isPending).toBe(false);
    expect(d.sendOtpCode).not.toHaveBeenCalled();
  });

  it("sends the code and advances to the code step holding the challenge", async () => {
    const d = deps();
    const state = await atCodeStep(d);
    expect(d.sendOtpCode).toHaveBeenCalledWith(email);
    expect(state.step).toBe("code");
    expect(state.challengeId).toBe("challenge-1");
    expect(state.code).toBe("");
    expect(state.errorKey).toBeNull();
    expect(state.noticeKey).toBeNull();
  });

  it("stays on email with the host error key when sending fails", async () => {
    const d = deps({
      sendOtpCode: vi.fn(async () => ({
        ok: false as const,
        code: "auth.otpRateLimited",
      })),
    });
    const { state } = await submitSignUpStep(
      { ...initialSignUpFlowState, email },
      d,
    );
    expect(state.step).toBe("email");
    expect(state.errorKey).toBe("auth.otpRateLimited");
    expect(state.challengeId).toBeNull();
  });

  it("verifies the code and advances to password holding the proof", async () => {
    const d = deps();
    const codeState = await atCodeStep(d);
    const { state } = await submitSignUpStep(
      { ...codeState, code: "123456" },
      d,
    );
    expect(d.verifyOtpCode).toHaveBeenCalledWith("challenge-1", "123456");
    expect(state.step).toBe("password");
    expect(state.verificationToken).toBe("proof-1");
    expect(state.errorKey).toBeNull();
  });

  it("rejects a malformed code locally without calling verify", async () => {
    const d = deps();
    const codeState = await atCodeStep(d);
    const { state } = await submitSignUpStep(
      { ...codeState, code: "12345" },
      d,
    );
    expect(state.step).toBe("code");
    expect(state.errorKey).toBe("auth.codeInvalid");
    expect(d.verifyOtpCode).not.toHaveBeenCalled();
  });

  it("stays on code, clears the entered code, on a wrong code", async () => {
    const d = deps({
      verifyOtpCode: vi.fn(async () => ({
        ok: false as const,
        code: "auth.otpInvalid",
      })),
    });
    const codeState = await atCodeStep(d);
    const { state } = await submitSignUpStep(
      { ...codeState, code: "000000" },
      d,
    );
    expect(state.step).toBe("code");
    expect(state.code).toBe("");
    expect(state.errorKey).toBe("auth.otpInvalid");
    expect(state.challengeId).toBe("challenge-1");
  });

  it("restarts at email when the challenge is gone", async () => {
    const d = deps();
    const { state } = await submitSignUpStep(
      {
        ...initialSignUpFlowState,
        step: "code",
        email,
        code: "123456",
        challengeId: null,
      },
      d,
    );
    expect(state.step).toBe("email");
    expect(state.errorKey).toBe("auth.verificationExpired");
    expect(d.verifyOtpCode).not.toHaveBeenCalled();
  });

  it("resends a fresh code, swaps the challenge and notices", async () => {
    const d = deps({
      sendOtpCode: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          challengeId: "challenge-1",
          resendAvailableAt: "",
        })
        .mockResolvedValueOnce({
          ok: true,
          challengeId: "challenge-2",
          resendAvailableAt: "",
        }),
    });
    const codeState = await atCodeStep(d);
    const state = await resendSignUpCode(
      { ...codeState, code: "123456", errorKey: "auth.otpInvalid" },
      d,
    );
    expect(d.sendOtpCode).toHaveBeenLastCalledWith(email);
    expect(state.step).toBe("code");
    expect(state.challengeId).toBe("challenge-2");
    expect(state.code).toBe("");
    expect(state.errorKey).toBeNull();
    expect(state.noticeKey).toBe("auth.codeResent");
    expect(state.isResendPending).toBe(false);
  });

  it("surfaces a resend failure as a host key and drops the notice", async () => {
    const d = deps({
      sendOtpCode: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          challengeId: "challenge-1",
          resendAvailableAt: "",
        })
        .mockResolvedValueOnce({
          ok: false,
          code: "auth.otpResendTooSoon",
        }),
    });
    const codeState = await atCodeStep(d);
    const state = await resendSignUpCode(
      { ...codeState, noticeKey: "auth.codeResent" },
      d,
    );
    expect(state.errorKey).toBe("auth.otpResendTooSoon");
    expect(state.noticeKey).toBeNull();
    expect(state.challengeId).toBe("challenge-1");
  });

  it("change-email returns to email keeping the address, clearing proof state", async () => {
    const d = deps();
    const codeState = await atCodeStep(d);
    const state = changeSignUpEmail({
      ...codeState,
      code: "123456",
      noticeKey: "auth.codeResent",
      errorKey: "auth.otpInvalid",
    });
    expect(state.step).toBe("email");
    expect(state.email).toBe(email);
    expect(state.code).toBe("");
    expect(state.challengeId).toBeNull();
    expect(state.verificationToken).toBeNull();
    expect(state.errorKey).toBeNull();
    expect(state.noticeKey).toBeNull();
  });

  it("creates the account on the password step and reports signed up", async () => {
    const d = deps();
    const codeState = await atCodeStep(d);
    const { state: passwordState } = await submitSignUpStep(
      { ...codeState, code: "123456" },
      d,
    );
    const { state, signedUp } = await submitSignUpStep(
      { ...passwordState, password: "long-enough" },
      d,
    );
    expect(d.signUpWithOtp).toHaveBeenCalledWith({
      email,
      password: "long-enough",
      verificationToken: "proof-1",
    });
    expect(signedUp).toBe(true);
    expect(state.isPending).toBe(false);
    expect(state.errorKey).toBeNull();
  });

  it("validates the password locally (weak password never reaches the api)", async () => {
    const d = deps();
    const { state, signedUp } = await submitSignUpStep(
      {
        ...initialSignUpFlowState,
        step: "password",
        email,
        password: "short",
        verificationToken: "proof-1",
      },
      d,
    );
    expect(signedUp).toBe(false);
    expect(state.step).toBe("password");
    expect(state.errorKey).toBe("auth.passwordTooShort");
    expect(d.signUpWithOtp).not.toHaveBeenCalled();
  });

  it("restarts at email on a spent proof, clearing secrets", async () => {
    const d = deps({
      signUpWithOtp: vi.fn(async () => ({
        ok: false as const,
        code: "auth.verificationExpired",
      })),
    });
    const { state, signedUp } = await submitSignUpStep(
      {
        ...initialSignUpFlowState,
        step: "password",
        email,
        code: "123456",
        password: "long-enough",
        challengeId: "challenge-1",
        verificationToken: "proof-1",
      },
      d,
    );
    expect(signedUp).toBe(false);
    expect(state.step).toBe("email");
    expect(state.errorKey).toBe("auth.verificationExpired");
    expect(state.password).toBe("");
    expect(state.code).toBe("");
    expect(state.challengeId).toBeNull();
    expect(state.verificationToken).toBeNull();
  });

  it("stays on password for other sign-up failures", async () => {
    const d = deps({
      signUpWithOtp: vi.fn(async () => ({
        ok: false as const,
        code: "auth.signUpFailed",
      })),
    });
    const { state } = await submitSignUpStep(
      {
        ...initialSignUpFlowState,
        step: "password",
        email,
        password: "long-enough",
        verificationToken: "proof-1",
      },
      d,
    );
    expect(state.step).toBe("password");
    expect(state.errorKey).toBe("auth.signUpFailed");
    expect(state.verificationToken).toBe("proof-1");
  });

  it("ignores a submit or resend while one is already pending", async () => {
    const d = deps();
    const pending: SignUpFlowState = {
      ...initialSignUpFlowState,
      email,
      isPending: true,
    };
    const { state, signedUp } = await submitSignUpStep(pending, d);
    expect(signedUp).toBe(false);
    expect(state).toBe(pending);
    const resending: SignUpFlowState = {
      ...initialSignUpFlowState,
      step: "code",
      email,
      isResendPending: true,
    };
    await expect(resendSignUpCode(resending, d)).resolves.toBe(resending);
    expect(d.sendOtpCode).not.toHaveBeenCalled();
  });

  it("a late resend never overwrites a changed email step (gate R1)", async () => {
    let resolveResend!: (v: {
      ok: true;
      challengeId: string;
      resendAvailableAt: string;
    }) => void;
    const d = deps({
      sendOtpCode: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          challengeId: "challenge-1",
          resendAvailableAt: "",
        })
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveResend = resolve;
            }),
        ),
    });
    const startedFrom = await atCodeStep(d);
    const pending = resendSignUpCode(startedFrom, d);
    // User changes email while the resend is still in flight.
    const changed = {
      ...changeSignUpEmail(startedFrom),
      email: "other@company.com",
    };
    resolveResend({
      ok: true,
      challengeId: "challenge-2",
      resendAvailableAt: "",
    });
    const result = await pending;
    const applied = applyResendResult(changed, startedFrom, result);
    expect(applied).toBe(changed);
    expect(applied.step).toBe("email");
    expect(applied.email).toBe("other@company.com");
  });

  it("a failed resend keeps a code entered while it was in flight (gate R1)", async () => {
    const d = deps({
      sendOtpCode: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          challengeId: "challenge-1",
          resendAvailableAt: "",
        })
        .mockResolvedValueOnce({ ok: false, code: "auth.otpResendTooSoon" }),
    });
    const startedFrom = await atCodeStep(d);
    const result = await resendSignUpCode(startedFrom, d);
    const current = { ...startedFrom, code: "654321", isResendPending: true };
    const applied = applyResendResult(current, startedFrom, result);
    expect(applied.code).toBe("654321");
    expect(applied.errorKey).toBe("auth.otpResendTooSoon");
    expect(applied.challengeId).toBe("challenge-1");
  });
});
