import type { Meta, StoryObj } from "@storybook/react-vite"
import { View } from "react-native"
import { OtpField } from "../blocks/otp"
import { SignInBlock } from "../blocks/sign-in"
import { SignUpBlock } from "../blocks/sign-up"
import { useBoardCopy, useBoardLocale } from "../../.storybook/locale"

// Manifest copy verbatim; web-rendered board only — no native claim.
// OTP slots stay ltr in both locales (digit order, otp.tsx).
const meta: Meta = { title: "Blocks" }
export default meta
type Story = StoryObj

function useSignInCopy() {
  const t = useBoardCopy()
  return {
    title: t("Sign in", "تسجيل الدخول"),
    description: t("Use your work email.", "استخدم بريد العمل."),
    identifier: {
      label: t("Email", "البريد الإلكتروني"),
      placeholder: t("name@company.com", "name@company.com"),
    },
    password: {
      label: t("Password", "كلمة المرور"),
      placeholder: t("Your password", "كلمة المرور"),
    },
    submitLabel: t("Sign in", "تسجيل الدخول"),
    submittingLabel: t("Signing in…", "جارٍ تسجيل الدخول…"),
    signUpPrompt: t("New here?", "جديد هنا؟"),
    signUpLabel: t("Create account", "إنشاء حساب"),
    forgotPasswordLabel: t("Forgot password?", "نسيت كلمة المرور؟"),
  }
}

const noop = () => {}

export const SignInStates: Story = {
  render: () => {
    const copy = useSignInCopy()
    const t = useBoardCopy()
    const filled = { identifier: "layla@company.com", password: "secret-password" }
    return (
      <View className="flex flex-col gap-8">
        <SignInBlock copy={copy} values={{ identifier: "", password: "" }}
          onIdentifierChange={noop} onPasswordChange={noop} onSubmit={noop}
          onSignUp={noop} onForgotPassword={noop} isPending={false} />
        <SignInBlock copy={copy} values={filled}
          onIdentifierChange={noop} onPasswordChange={noop} onSubmit={noop}
          onSignUp={noop} onForgotPassword={noop} isPending={false} />
        <SignInBlock copy={copy} values={filled}
          onIdentifierChange={noop} onPasswordChange={noop} onSubmit={noop}
          onSignUp={noop} onForgotPassword={noop} isPending />
        <SignInBlock copy={copy} values={filled}
          onIdentifierChange={noop} onPasswordChange={noop} onSubmit={noop}
          onSignUp={noop} onForgotPassword={noop} isPending={false}
          errorMessage={t("Email or password is incorrect.", "البريد أو كلمة المرور غير صحيحة.")} />
      </View>
    )
  },
}

export const OtpStates: Story = {
  render: () => {
    const t = useBoardCopy()
    const locale = useBoardLocale()
    const label = t("Verification code", "رمز التحقق")
    return (
      <View className="flex flex-col gap-8" key={locale}>
        <OtpField label={label} labelSrOnly={false} value="" onChange={noop} length={6} />
        <OtpField label={label} labelSrOnly={false} value="123" onChange={noop} length={6} />
        <OtpField label={label} labelSrOnly={false} value="123456" onChange={noop} length={6} />
        <OtpField label={label} labelSrOnly={false} value="12" onChange={noop} length={6} autoFocus />
        <OtpField label={label} labelSrOnly={false} value="123456" onChange={noop} length={6}
          errorMessage={t("That code is incorrect.", "هذا الرمز غير صحيح.")} />
        <OtpField label={label} labelSrOnly={false} value="123456" onChange={noop} length={6} disabled />
      </View>
    )
  },
}

function useSignUpCopy(step: number) {
  const t = useBoardCopy()
  return {
    stepLabel: t(`Step ${step} of 3`, `الخطوة ${step} من 3`),
    email: {
      title: t("Create account", "إنشاء حساب"),
      description: t("Use your work email.", "استخدم بريد العمل."),
      label: t("Email", "البريد الإلكتروني"),
      placeholder: t("name@company.com", "name@company.com"),
      submitLabel: t("Send code", "إرسال الرمز"),
      submittingLabel: t("Sending code…", "جارٍ إرسال الرمز…"),
    },
    code: {
      title: t("Enter the code", "أدخل الرمز"),
      description: t("We sent a code to your email.", "أرسلنا رمزاً إلى بريدك الإلكتروني."),
      label: t("Verification code", "رمز التحقق"),
      submitLabel: t("Verify code", "التحقق من الرمز"),
      submittingLabel: t("Verifying code…", "جارٍ التحقق من الرمز…"),
      resendLabel: t("Resend code", "إعادة إرسال الرمز"),
      changeEmailLabel: t("Change email", "تغيير البريد الإلكتروني"),
    },
    password: {
      title: t("Set a password", "تعيين كلمة المرور"),
      description: t("Choose a password for your account.", "اختر كلمة مرور لحسابك."),
      label: t("Password", "كلمة المرور"),
      placeholder: t("Your password", "كلمة المرور"),
      submitLabel: t("Create account", "إنشاء حساب"),
      submittingLabel: t("Creating account…", "جارٍ إنشاء الحساب…"),
    },
  }
}

export const SignUpStates: Story = {
  render: () => {
    const t = useBoardCopy()
    const values = { email: "layla@company.com", code: "123456", password: "secret-password" }
    const common = {
      values, codeLength: 6, onEmailChange: noop, onCodeChange: noop,
      onPasswordChange: noop, onSubmit: noop, onResendCode: noop,
      onChangeEmail: noop, isPending: false,
    }
    return (
      <View className="flex flex-col gap-8">
        <SignUpBlock copy={useSignUpCopy(1)} step="email" {...common} />
        <SignUpBlock copy={useSignUpCopy(2)} step="code" {...common}
          noticeMessage={t("Code resent.", "أُعيد إرسال الرمز.")} />
        <SignUpBlock copy={useSignUpCopy(3)} step="password" {...common} />
        <SignUpBlock copy={useSignUpCopy(1)} step="email" {...common} isPending />
        <SignUpBlock copy={useSignUpCopy(2)} step="code" {...common}
          errorMessage={t("That code is incorrect.", "هذا الرمز غير صحيح.")} />
      </View>
    )
  },
}
