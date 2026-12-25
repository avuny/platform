import { Link } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

export default function NotFoundRoute() {
  const { t } = useTranslation();
  return (
    <View className="flex-1 justify-center bg-background px-6">
      <Text className="text-foreground">{t("shell.notFoundTitle")}</Text>
      <Text className="text-muted-foreground">{t("shell.notFoundBody")}</Text>
      <Link href="/">
        <Text className="text-primary">{t("shell.backHome")}</Text>
      </Link>
    </View>
  );
}
