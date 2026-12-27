import type { Meta, StoryObj } from "@storybook/react-vite"
import { Info, TriangleAlert } from "lucide-react-native"
import { View } from "react-native"
import { Alert, AlertDescription, AlertTitle } from "../components/alert"
import { Avatar, AvatarFallback } from "../components/avatar"
import { Skeleton } from "../components/skeleton"
import { Text } from "../components/text"
import { useBoardCopy } from "../../.storybook/locale"

// Manifest copy verbatim (src/board/board-manifest.ts); web-rendered
// via react-native-web + Uniwind — no native claim (issue #65).
const meta: Meta = { title: "Primitives/Feedback" }
export default meta
type Story = StoryObj

export const Alerts: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Alert icon={Info}>
          <AlertTitle>{t("Heads up", "تنبيه")}</AlertTitle>
          <AlertDescription>{t("Stock is running low.", "المخزون يقترب من النفاد.")}</AlertDescription>
        </Alert>
        <Alert icon={TriangleAlert} variant="destructive">
          <AlertTitle>{t("Heads up", "تنبيه")}</AlertTitle>
          <AlertDescription>{t("Stock is running low.", "المخزون يقترب من النفاد.")}</AlertDescription>
        </Alert>
      </View>
    )
  },
}

export const Avatars: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-row items-center gap-4">
        <Avatar alt={t("Layla Hassan", "ليلى حسن")}>
          <AvatarFallback>
            <Text>{t("LH", "لح")}</Text>
          </AvatarFallback>
        </Avatar>
        <Text>{t("Layla Hassan", "ليلى حسن")}</Text>
      </View>
    )
  },
}

export const Skeletons: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-2" accessibilityLabel={t("Loading invoice", "جارٍ تحميل الفاتورة")}>
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-32" />
        <Text className="text-muted-foreground">{t("Loading invoice", "جارٍ تحميل الفاتورة")}</Text>
      </View>
    )
  },
}
