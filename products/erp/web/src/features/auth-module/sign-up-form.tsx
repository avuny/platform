import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useState } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { InputField } from "@avuny/web-ui/blocks/form/fields/input-field";
import { OtpField } from "@avuny/web-ui/blocks/form/fields/otp-field";
import { FormShell } from "@avuny/web-ui/blocks/form/form-shell";
import { SubmitButton } from "@avuny/web-ui/blocks/form/submit-button";
import { useMultiStep } from "@avuny/web-ui/blocks/multi-step/hooks/use-multi-step";
import { isolateLtr } from "../../lib/bidi.js";
import {
  useSendOtpCode,
  useSignUpWithOtp,
  useVerifyOtpCode,
} from "./auth-api.js";
import { passwordMinLength } from "./sign-in-schema.js";
import {
  otpCodeLength,
  signUpCodeSchema,
  signUpEmailSchema,
  signUpPasswordSchema,
  type SignUpCodeValues,
  type SignUpEmailValues,
  type SignUpPasswordValues,
} from "./sign-up-schema.js";

// Sign-up with OTP (issue #83): email -> code -> password -> signed-in
// landing. Markup from @avuny/web-ui blocks only; generated hooks
// stay behind auth-api.ts. challengeId / verification token live in
// component memory only. Schema messages are i18n keys, translated
// host-side before blocks render them verbatim (sign-in pattern).
const steps = ["email", "code", "password"] as const;

export const SignUpForm = ({
  onSignedUp,
}: {
  onSignedUp: () => void;
}) => {
  const { t } = useTranslation();
  const { step, current, total, goTo, next, back } = useMultiStep({ steps });
  const [email, setEmail] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(
    null,
  );
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [noticeKey, setNoticeKey] = useState<string | null>(null);

  const sendOtp = useSendOtpCode();
  const verifyOtp = useVerifyOtpCode();
  const signUp = useSignUpWithOtp();

  const translatingResolver = <TValues extends Record<string, string>>(
    schema: Parameters<typeof standardSchemaResolver>[0],
  ): Resolver<TValues> => {
    const base = standardSchemaResolver(schema) as Resolver<TValues>;
    return async (values, context, options) => {
      const result = await base(values, context, options);
      const errors = Object.fromEntries(
        Object.entries(result.errors).map(([field, error]) => [
          field,
          error && "message" in error
            ? {
                ...error,
                message: t(error.message as string, {
                  min: passwordMinLength,
                }),
              }
            : error,
        ]),
      );
      return { ...result, errors } as typeof result;
    };
  };

  const emailForm = useForm<SignUpEmailValues>({
    resolver: translatingResolver(signUpEmailSchema),
    defaultValues: { email: "" },
  });
  const codeForm = useForm<SignUpCodeValues>({
    resolver: translatingResolver(signUpCodeSchema),
    defaultValues: { code: "" },
  });
  const passwordForm = useForm<SignUpPasswordValues>({
    resolver: translatingResolver(signUpPasswordSchema),
    defaultValues: { password: "" },
  });

  const requestCode = async (targetEmail: string): Promise<boolean> => {
    setErrorKey(null);
    setNoticeKey(null);
    const result = await sendOtp.sendOtpCode(targetEmail);
    if (!result.ok) {
      setErrorKey(result.code);
      return false;
    }
    setChallengeId(result.challengeId);
    return true;
  };

  const onEmailSubmit = emailForm.handleSubmit(async (values) => {
    if (await requestCode(values.email)) {
      setEmail(values.email);
      codeForm.reset({ code: "" });
      next();
    }
  });

  const onCodeSubmit = codeForm.handleSubmit(async (values) => {
    if (!challengeId) {
      setErrorKey("auth.verificationExpired");
      goTo("email");
      return;
    }
    setErrorKey(null);
    const result = await verifyOtp.verifyOtpCode(challengeId, values.code);
    if (!result.ok) {
      // Wrong/expired code: translated messageKey error, stay on step.
      setErrorKey(result.code);
      codeForm.reset({ code: "" });
      return;
    }
    setVerificationToken(result.verificationToken);
    next();
  });

  const onPasswordSubmit = passwordForm.handleSubmit(async (values) => {
    if (!verificationToken) {
      setErrorKey("auth.verificationExpired");
      goTo("email");
      return;
    }
    setErrorKey(null);
    const result = await signUp.signUpWithOtp({
      email,
      password: values.password,
      verificationToken,
    });
    if (!result.ok) {
      setErrorKey(result.code);
      if (result.code === "auth.verificationExpired") goTo("email");
      return;
    }
    onSignedUp();
  });

  const stepLabel = t("auth.stepOf", { current, total });
  // Server WEAK_PASSWORD maps to auth.passwordTooShort, whose ICU
  // copy carries {min}; every error render must pass it (005 cure).
  const errorMessage = errorKey
    ? t(errorKey, { min: passwordMinLength })
    : null;

  if (step === "email") {
    return (
      <FormShell
        title={t("auth.signUpTitle")}
        description={t("auth.signUpEmailBody")}
        errorMessage={errorMessage}
      >
        <p className="text-sm text-muted-foreground">{stepLabel}</p>
        <form onSubmit={onEmailSubmit} noValidate className="grid gap-4">
          <InputField
            control={emailForm.control}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoFocus
            className="[&_input]:[direction:ltr]"
            copy={{
              label: t("auth.email"),
              placeholder: t("auth.emailPlaceholder"),
              required: true,
            }}
          />
          <SubmitButton
            loading={sendOtp.isPending}
            label={t("auth.sendCode")}
            loadingLabel={t("auth.sendingCode")}
          />
        </form>
      </FormShell>
    );
  }

  if (step === "code") {
    return (
      <FormShell
        title={t("auth.signUpCodeTitle")}
        description={t("auth.signUpCodeBody", { email: isolateLtr(email) })}
        errorMessage={errorMessage}
      >
        <p className="text-sm text-muted-foreground">{stepLabel}</p>
        {noticeKey ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t(noticeKey)}
          </p>
        ) : null}
        <form onSubmit={onCodeSubmit} noValidate className="grid gap-4">
          <OtpField
            control={codeForm.control}
            name="code"
            label={t("auth.code")}
            labelSrOnly={false}
            length={otpCodeLength}
            autoFocus
          />
          <SubmitButton
            loading={verifyOtp.isPending}
            label={t("auth.verifyCode")}
            loadingLabel={t("auth.verifyingCode")}
          />
          <div className="flex flex-wrap gap-2">
            {/* Secondary actions on the legal form button block
                (type=button + outline variant); no plain host
                buttons, primitives stay inside web-ui (005 cure). */}
            <SubmitButton
              type="button"
              variant="outline"
              label={t("auth.resendCode")}
              disabled={sendOtp.isPending}
              onClick={() => {
                void requestCode(email).then((ok) => {
                  if (ok) setNoticeKey("auth.codeResent");
                });
              }}
            />
            <SubmitButton
              type="button"
              variant="outline"
              label={t("auth.changeEmail")}
              onClick={() => {
                setErrorKey(null);
                back();
              }}
            />
          </div>
        </form>
      </FormShell>
    );
  }

  return (
    <FormShell
      title={t("auth.signUpPasswordTitle")}
      description={t("auth.signUpPasswordBody", { email: isolateLtr(email) })}
      errorMessage={errorMessage}
    >
      <p className="text-sm text-muted-foreground">{stepLabel}</p>
      <form onSubmit={onPasswordSubmit} noValidate className="grid gap-4">
        <InputField
          control={passwordForm.control}
          name="password"
          type="password"
          autoComplete="new-password"
          autoFocus
          copy={{ label: t("auth.password"), required: true }}
        />
        <SubmitButton
          loading={signUp.isPending}
          label={t("auth.createAccount")}
          loadingLabel={t("auth.creatingAccount")}
        />
      </form>
    </FormShell>
  );
};
