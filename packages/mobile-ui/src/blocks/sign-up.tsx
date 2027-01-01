import { Button } from '@avuny/mobile-ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@avuny/mobile-ui/components/card';
import { Input } from '@avuny/mobile-ui/components/input';
import { Label } from '@avuny/mobile-ui/components/label';
import { Text } from '@avuny/mobile-ui/components/text';
import { View } from 'react-native';
import { OtpField } from './otp';
import { canSubmitSignUp, type SignUpStep, type SignUpValues } from './sign-up-logic';

export type { SignUpStep, SignUpValues } from './sign-up-logic';

/**
 * Sign-up block (issue #83): the legal host-consumption layer for
 * erp/mobile's sign-up screen, mirroring the erp/web sign-up flow
 * shape (`products/erp/web/src/features/auth-module/
 * sign-up-form.tsx`): email -> code -> password, one step rendered
 * at a time, copy built and injected by the container, callbacks
 * out, no i18n, API, auth or navigation knowledge. Books mobile
 * sign-up is scaffold only, so the web flow is the proven shape
 * (sign-in block pattern, issue #69).
 *
 * Controlled and presentational (blocks layer: no fetching, state
 * or navigation — `.agents/rules/70-frontend.md`); the feature/host
 * owns the current step, values, validation messages, challenge /
 * verification-token memory and submission. The code step composes
 * the OTP block (`blocks/otp`); `codeLength` is host-supplied like
 * there. Named divergences from web: controlled props instead of
 * react-hook-form (mobile-ui has no form-library dependency), and
 * form-level `errorMessage`/`noticeMessage` only — field errors
 * arrive already localised through `errorMessage`, as in the
 * sign-in block. Identifier is email-only UI (D-AUTH-06).
 */
export type SignUpStepCopy = {
  title: string;
  description: string;
  submitLabel: string;
  submittingLabel: string;
};

export type SignUpCopy = {
  /** Already localised, e.g. "Step 1 of 3". */
  stepLabel: string;
  email: SignUpStepCopy & {
    label: string;
    placeholder: string;
  };
  code: SignUpStepCopy & {
    label: string;
    resendLabel: string;
    changeEmailLabel: string;
  };
  password: SignUpStepCopy & {
    label: string;
    placeholder: string;
  };
};

export type SignUpBlockProps = {
  copy: SignUpCopy;
  step: SignUpStep;
  values: SignUpValues;
  /** Host passes the contracts `OTP_CODE_LENGTH` (otp.tsx pattern). */
  codeLength: number;
  onEmailChange: (email: string) => void;
  onCodeChange: (code: string) => void;
  onPasswordChange: (password: string) => void;
  onSubmit: () => void;
  /** Code step only: request a fresh code for the same email. */
  onResendCode: () => void;
  /** Code step only: back to the email step. Host decides. */
  onChangeEmail: () => void;
  /** Called with the code when the last slot fills (auto-submit). */
  onCodeComplete?: (code: string) => void;
  isPending: boolean;
  /** Resend in flight; disables resend without blocking verify. */
  isResendPending?: boolean;
  /** Already localised. Shown as the form-level error. */
  errorMessage?: string | null;
  /** Already localised, e.g. "Code resent". Code step notice. */
  noticeMessage?: string | null;
};

export function SignUpBlock({
  copy,
  step,
  values,
  codeLength,
  onEmailChange,
  onCodeChange,
  onPasswordChange,
  onSubmit,
  onResendCode,
  onChangeEmail,
  onCodeComplete,
  isPending,
  isResendPending = false,
  errorMessage,
  noticeMessage,
}: SignUpBlockProps) {
  const stepCopy = copy[step];
  const canSubmit = canSubmitSignUp(
    step,
    values,
    codeLength,
    isPending || isResendPending,
  );
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{stepCopy.title}</CardTitle>
        <CardDescription>{stepCopy.description}</CardDescription>
      </CardHeader>
      <CardContent className="gap-6">
        <Text className="text-muted-foreground text-sm">{copy.stepLabel}</Text>
        {errorMessage ? (
          <Text role="alert" className="text-destructive text-sm">
            {errorMessage}
          </Text>
        ) : null}
        {step === 'code' && noticeMessage ? (
          <Text role="status" className="text-muted-foreground text-sm">
            {noticeMessage}
          </Text>
        ) : null}
        {step === 'email' ? (
          <View className="gap-2">
            <Label>{copy.email.label}</Label>
            <Input
              value={values.email}
              onChangeText={onEmailChange}
              placeholder={copy.email.placeholder}
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              editable={!isPending}
              accessibilityLabel={copy.email.label}
              onSubmitEditing={canSubmit ? onSubmit : undefined}
              returnKeyType="go"
            />
          </View>
        ) : null}
        {step === 'code' ? (
          <OtpField
            label={copy.code.label}
            labelSrOnly={false}
            value={values.code}
            onChange={onCodeChange}
            length={codeLength}
            disabled={isPending || isResendPending}
            onComplete={onCodeComplete}
          />
        ) : null}
        {step === 'password' ? (
          <View className="gap-2">
            <Label>{copy.password.label}</Label>
            <Input
              value={values.password}
              onChangeText={onPasswordChange}
              placeholder={copy.password.placeholder}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              editable={!isPending}
              accessibilityLabel={copy.password.label}
              onSubmitEditing={canSubmit ? onSubmit : undefined}
              returnKeyType="go"
            />
          </View>
        ) : null}
        <Button className="w-full" disabled={!canSubmit} onPress={onSubmit}>
          <Text className="text-primary-foreground text-sm font-medium">
            {isPending ? stepCopy.submittingLabel : stepCopy.submitLabel}
          </Text>
        </Button>
        {step === 'code' ? (
          <View className="flex-row flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={isPending || isResendPending}
              onPress={onResendCode}>
              <Text className="text-sm">{copy.code.resendLabel}</Text>
            </Button>
            <Button
              variant="outline"
              disabled={isPending || isResendPending}
              onPress={onChangeEmail}>
              <Text className="text-sm">{copy.code.changeEmailLabel}</Text>
            </Button>
          </View>
        ) : null}
      </CardContent>
    </Card>
  );
}
