import { SignUpBlock } from "@avuny/mobile-ui/blocks/sign-up";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { isolateLtr } from "../../lib/bidi";
import { nextLocale } from "../../lib/language";
import { useLanguage, useTheme } from "../../lib/providers";
import { nextThemeMode } from "../../lib/theme";
import { sendOtpCode, signUpWithOtp, verifyOtpCode } from "./auth-api";
import { errorMessageValues } from "./sign-in-schema";
import {
  applyResendResult,
  changeSignUpEmail,
  initialSignUpFlowState,
  resendSignUpCode,
  signUpStepNumber,
  signUpTotalSteps,
  submitSignUpStep,
  type SignUpFlowState,
} from "./sign-up-flow";
import { otpCodeLength } from "./sign-up-schema";

// Thin host screen (issue #83): the @avuny/mobile-ui sign-up block
// renders one step at a time, sign-up-flow owns step transitions
// against the auth-api adapter, and copy is built here from host
// i18n (blocks carry no i18n/API/navigation). Features never
// navigate; the route decides via onSignedUp. Validation stays
// first-issue form-level, like sign-in: the block's contract has
// a form-level errorMessage only. Error/notice keys are host keys
// mapped in auth-api/flow, never server copy.
const deps = { sendOtpCode, verifyOtpCode, signUpWithOtp };

export const SignUpScreen = ({
  onSignedUp,
}: {
  onSignedUp: () => void;
}) => {
  const { t } = useTranslation();
  const { locale, setLocale } = useLanguage();
  const { mode, setMode } = useTheme();
  const modeLabel =
    mode === "light"
      ? t("shell.themeLight")
      : mode === "dark"
        ? t("shell.themeDark")
        : t("shell.themeSystem");
  const [state, setState] = useState<SignUpFlowState>(
    initialSignUpFlowState,
  );
  // In-flight guard across renders: code auto-submit on completion
  // can race a manual tap before the pending state re-renders.
  const inFlight = useRef(false);

  const submit = async (snapshot: SignUpFlowState) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setState({ ...snapshot, isPending: true });
    try {
      const result = await submitSignUpStep(snapshot, deps);
      setState(result.state);
      if (result.signedUp) onSignedUp();
    } finally {
      inFlight.current = false;
    }
  };

  const resend = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const startedFrom = state;
    setState({ ...state, isResendPending: true });
    try {
      const result = await resendSignUpCode(startedFrom, deps);
      // Generation guard (gate R1): never let a late resend restore
      // its captured snapshot over a changed email/step.
      setState((current) => applyResendResult(current, startedFrom, result));
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      {/* Language/theme entries mirror sign-in (#36): Arabic and
          dark/light must be reachable pre-auth on this screen too,
          for EN/AR x dark/light captures. Label names the target
          language / the current mode. */}
      <View className="mb-4 flex-row items-center gap-2 self-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("shell.language")}
          onPress={() => setLocale(nextLocale(locale))}
          className="min-h-11 justify-center rounded-md px-3 py-2"
        >
          <Text className="text-primary">
            {locale === "ar" ? "English" : "العربية"}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("shell.theme")}: ${modeLabel}`}
          onPress={() => setMode(nextThemeMode(mode))}
          className="min-h-11 justify-center rounded-md px-3 py-2"
        >
          <Text className="text-primary">
            {t("shell.theme")}: {modeLabel}
          </Text>
        </Pressable>
      </View>
      <SignUpBlock
        copy={{
          stepLabel: t("auth.stepOf", {
            current: signUpStepNumber(state.step),
            total: signUpTotalSteps,
          }),
          email: {
            title: t("auth.signUpTitle"),
            description: t("auth.signUpEmailBody"),
            submitLabel: t("auth.sendCode"),
            submittingLabel: t("auth.sendingCode"),
            label: t("auth.email"),
            placeholder: t("auth.emailPlaceholder"),
          },
          code: {
            title: t("auth.signUpCodeTitle"),
            description: t("auth.signUpCodeBody", {
              email: isolateLtr(state.email),
            }),
            submitLabel: t("auth.verifyCode"),
            submittingLabel: t("auth.verifyingCode"),
            label: t("auth.code"),
            resendLabel: t("auth.resendCode"),
            changeEmailLabel: t("auth.changeEmail"),
          },
          password: {
            title: t("auth.signUpPasswordTitle"),
            description: t("auth.signUpPasswordBody", {
              email: isolateLtr(state.email),
            }),
            submitLabel: t("auth.createAccount"),
            submittingLabel: t("auth.creatingAccount"),
            label: t("auth.password"),
            placeholder: t("auth.passwordPlaceholder"),
          },
        }}
        step={state.step}
        values={{
          email: state.email,
          code: state.code,
          password: state.password,
        }}
        codeLength={otpCodeLength}
        onEmailChange={(email) => setState({ ...state, email })}
        onCodeChange={(code) => {
          if (!state.isResendPending) setState({ ...state, code });
        }}
        onPasswordChange={(password) => setState({ ...state, password })}
        onSubmit={() => void submit(state)}
        onResendCode={() => void resend()}
        onChangeEmail={() => {
          if (!state.isResendPending) setState(changeSignUpEmail(state));
        }}
        onCodeComplete={(code) => void submit({ ...state, code })}
        isPending={state.isPending}
        isResendPending={state.isResendPending}
        errorMessage={
          state.errorKey
            ? t(state.errorKey, errorMessageValues(state.errorKey))
            : null
        }
        noticeMessage={state.noticeKey ? t(state.noticeKey) : null}
      />
    </View>
  );
};
