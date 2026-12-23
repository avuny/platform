import { Button } from '@avuny/mobile-ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@avuny/mobile-ui/components/card';
import { Input } from '@avuny/mobile-ui/components/input';
import { Label } from '@avuny/mobile-ui/components/label';
import { Text } from '@avuny/mobile-ui/components/text';
import { View } from 'react-native';
import { canSubmitSignIn, type SignInValues } from './sign-in-logic';

export type { SignInValues } from './sign-in-logic';

/**
 * Sign-in block (issue #69): the legal host-consumption layer for
 * erp/mobile (#36), mirroring the books web `SignInForm` contract
 * (`apps/web/src/features/auth/sign-in/sign-in-form.tsx`): copy is
 * built and injected by the container, callbacks out, no i18n, API,
 * auth or navigation knowledge. Books mobile sign-in is scaffold
 * only (`apps/mobile/src/app/(auth)/sign-in.tsx`), so there is no
 * books mobile form to port; the web form is the proven shape.
 *
 * Controlled and presentational (blocks layer: no fetching, state or
 * navigation — `.agents/rules/70-frontend.md`); the feature/host owns
 * values, validation messages and submission. Identifier is
 * email-only UI (D-AUTH-06); the infrastructure accepting
 * email+phone+username is not this block's concern.
 */
export type SignInCopy = {
  title: string;
  description: string;
  identifier: { label: string; placeholder: string };
  password: { label: string; placeholder: string };
  submitLabel: string;
  submittingLabel: string;
  signUpPrompt: string;
  signUpLabel: string;
  forgotPasswordLabel: string;
};

export type SignInBlockProps = {
  copy: SignInCopy;
  values: SignInValues;
  onIdentifierChange: (identifier: string) => void;
  onPasswordChange: (password: string) => void;
  onSubmit: () => void;
  /** Where "Sign up" goes. The route decides how to navigate. */
  onSignUp: () => void;
  /** Where "Forgot password" goes. The route decides how to navigate. */
  onForgotPassword: () => void;
  isPending: boolean;
  /** Already localised. Shown as the form-level error. */
  errorMessage?: string | null;
};

export function SignInBlock({
  copy,
  values,
  onIdentifierChange,
  onPasswordChange,
  onSubmit,
  onSignUp,
  onForgotPassword,
  isPending,
  errorMessage,
}: SignInBlockProps) {
  const canSubmit = canSubmitSignIn(values, isPending);
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="gap-6">
        {errorMessage ? (
          <Text role="alert" className="text-destructive text-sm">
            {errorMessage}
          </Text>
        ) : null}
        <View className="gap-2">
          <Label>{copy.identifier.label}</Label>
          <Input
            value={values.identifier}
            onChangeText={onIdentifierChange}
            placeholder={copy.identifier.placeholder}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            editable={!isPending}
            accessibilityLabel={copy.identifier.label}
          />
        </View>
        <View className="gap-2">
          <View className="flex-row items-center justify-between">
            <Label>{copy.password.label}</Label>
            <Button variant="link" size="sm" disabled={isPending} onPress={onForgotPassword}>
              <Text className="text-muted-foreground text-xs">{copy.forgotPasswordLabel}</Text>
            </Button>
          </View>
          <Input
            value={values.password}
            onChangeText={onPasswordChange}
            placeholder={copy.password.placeholder}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            editable={!isPending}
            accessibilityLabel={copy.password.label}
            onSubmitEditing={canSubmit ? onSubmit : undefined}
            returnKeyType="go"
          />
        </View>
        <Button className="w-full" disabled={!canSubmit} onPress={onSubmit}>
          <Text className="text-primary-foreground text-sm font-medium">
            {isPending ? copy.submittingLabel : copy.submitLabel}
          </Text>
        </Button>
        <View className="flex-row items-center justify-center gap-1">
          <Text className="text-muted-foreground text-sm">{copy.signUpPrompt}</Text>
          <Button variant="link" size="sm" disabled={isPending} onPress={onSignUp}>
            <Text className="text-sm">{copy.signUpLabel}</Text>
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}
