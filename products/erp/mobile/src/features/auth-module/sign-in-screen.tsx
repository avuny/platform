import { SignInBlock } from "@avuny/mobile-ui/blocks/sign-in";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { signIn } from "./auth-api";
import { nextLocale } from "../../lib/language";
import { useLanguage, useTheme } from "../../lib/providers";
import { nextThemeMode } from "../../lib/theme";
import { errorMessageValues, signInSchema } from "./sign-in-schema";

// Thin host screen: the @avuny/mobile-ui sign-in block renders,
// this feature owns values, validation and submission, and copy is
// built here from host i18n (blocks carry no i18n/API/navigation).
// Features never navigate; the route decides via callbacks.
// Validation stays first-issue form-level: the block's contract has
// a form-level errorMessage only, no field-error props (named in
// #36, not worse than the plain-RN stub it replaces).
export const SignInScreen = ({
  onSignedIn,
}: {
  onSignedIn: () => void;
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrorKey(parsed.error.issues[0]?.message ?? "auth.invalidCredentials");
      return;
    }
    setSubmitting(true);
    const result = await signIn(parsed.data);
    setSubmitting(false);
    if (result.ok) onSignedIn();
    else setErrorKey(result.code);
  };

  // Named interim (#36): no sign-up / forgot-password routes exist
  // in this host yet, so the block's callbacks surface the honest
  // not-configured message instead of fake navigation or dead
  // buttons, until those auth routes land.
  const notConfigured = () => setErrorKey("auth.notConfigured");

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      {/* Language entry (issue #36): Arabic must be reachable on the
          shipped head, pre-auth, for EN/AR captures. The switch is
          live for copy; native RTL layout applies after reload
          (I18nManager.forceRTL), and the persisted locale restores
          Arabic on that boot. Label names the target language. */}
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
        {/* Theme entry (issue #36): light/dark must be selectable
            independently of the OS on the shipped head, pre-auth,
            for dark/light captures — same reachability rule as
            language. Cycles system -> light -> dark; the mode
            persists in SecureStore and restores on boot. Label
            names the current mode. */}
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
      <SignInBlock
        copy={{
          title: t("auth.signInTitle"),
          description: t("auth.signInBody"),
          identifier: {
            label: t("auth.email"),
            placeholder: t("auth.emailPlaceholder"),
          },
          password: {
            label: t("auth.password"),
            placeholder: t("auth.passwordPlaceholder"),
          },
          submitLabel: t("auth.submit"),
          submittingLabel: t("auth.submitting"),
          signUpPrompt: t("auth.signUpPrompt"),
          signUpLabel: t("auth.signUp"),
          forgotPasswordLabel: t("auth.forgotPassword"),
        }}
        values={{ identifier: email, password }}
        onIdentifierChange={setEmail}
        onPasswordChange={setPassword}
        onSubmit={() => void submit()}
        onSignUp={notConfigured}
        onForgotPassword={notConfigured}
        isPending={submitting}
        errorMessage={errorKey ? t(errorKey, errorMessageValues(errorKey)) : null}
      />
    </View>
  );
};
