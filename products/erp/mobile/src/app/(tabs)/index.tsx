import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

// Welcome shell. Plain RN text: @avuny/mobile-ui has no welcome
// block yet (sign-in/otp only); a block lands with its slice.
export default function WelcomeRoute() {
  const { t } = useTranslation();
  return (
    <View className="flex-1 justify-center bg-background px-6">
      <Text className="text-foreground">{t("shell.welcomeTitle")}</Text>
      <Text className="text-muted-foreground">{t("shell.welcomeBody")}</Text>
    </View>
  );
}
