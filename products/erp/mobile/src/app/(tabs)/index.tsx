import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

// Welcome shell. Plain RN elements until @avuny/mobile-ui (#35).
export default function WelcomeRoute() {
  const { t } = useTranslation();
  return (
    <View className="flex-1 justify-center bg-background px-6">
      <Text className="text-foreground">{t("shell.welcomeTitle")}</Text>
      <Text className="text-muted-foreground">{t("shell.welcomeBody")}</Text>
    </View>
  );
}
