import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import { signIn } from "./auth-api";
import { signInSchema } from "./sign-in-schema";

// Plain RN elements as named stubs until the @avuny/mobile-ui
// blocks layer (#69) merges: no host-local reusable components,
// no primitive imports.
// Features never navigate; the route decides via callbacks.
export const SignInScreen = ({
  onSignedIn,
}: {
  onSignedIn: () => void;
}) => {
  const { t } = useTranslation();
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

  return (
    <View className="flex-1 justify-center bg-background px-6">
      <Text className="text-foreground">{t("auth.signInTitle")}</Text>
      <Text className="text-muted-foreground">{t("auth.signInBody")}</Text>
      <Text className="text-foreground">{t("auth.email")}</Text>
      <TextInput
        accessibilityLabel={t("auth.email")}
        autoCapitalize="none"
        autoComplete="email"
        className="border border-input bg-card text-card-foreground"
        keyboardType="email-address"
        onChangeText={setEmail}
        placeholder={t("auth.emailPlaceholder")}
        value={email}
      />
      <Text className="text-foreground">{t("auth.password")}</Text>
      <TextInput
        accessibilityLabel={t("auth.password")}
        autoComplete="password"
        className="border border-input bg-card text-card-foreground"
        onChangeText={setPassword}
        secureTextEntry
        value={password}
      />
      {errorKey ? (
        <Text className="text-destructive">{t(errorKey)}</Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        className="bg-primary"
        disabled={submitting}
        onPress={() => void submit()}
      >
        <Text className="text-primary-foreground">
          {t(submitting ? "auth.submitting" : "auth.submit")}
        </Text>
      </Pressable>
    </View>
  );
};
