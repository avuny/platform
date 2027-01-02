import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useCurrentIdentity } from "../../features/auth-module/auth-api";

// Welcome shell. Plain RN text: @avuny/mobile-ui has no welcome
// block yet (sign-in/otp only); a block lands with its slice.
// Session proof is the live /auth/me identity (issue #83
// criterion 4, #447 criterion 3), mirroring erp/web dashboard:
// a rendered identity means the api accepted the session, never
// a locally invented "signed in" state. If /auth/me fails, the
// translated error is shown plainly.
export default function WelcomeRoute() {
  const { t } = useTranslation();
  const { identity, isPending, isError, errorKey } = useCurrentIdentity();
  return (
    <View className="flex-1 justify-center gap-3 bg-background px-6">
      <Text className="text-foreground">{t("shell.welcomeTitle")}</Text>
      <Text className="text-muted-foreground">{t("shell.welcomeBody")}</Text>
      {isPending ? (
        <Text className="text-muted-foreground">
          {t("auth.loadingIdentity")}
        </Text>
      ) : null}
      {isError ? (
        <Text className="text-muted-foreground">
          {t(errorKey ?? "auth.sessionExpired")}
        </Text>
      ) : null}
      {identity ? (
        <View className="gap-2">
          <View className="gap-0.5">
            <Text className="text-foreground">{t("auth.identityId")}</Text>
            <Text className="text-muted-foreground">{identity.identityId}</Text>
          </View>
          <View className="gap-0.5">
            <Text className="text-foreground">{t("auth.sessionId")}</Text>
            <Text className="text-muted-foreground">{identity.sessionId}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
