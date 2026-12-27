import type { Meta, StoryObj } from "@storybook/react-vite"
import { Search } from "lucide-react-native"
import { View } from "react-native"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "../components/card"
import { Icon } from "../components/icon"
import { NativeOnlyAnimatedView } from "../components/native-only-animated-view"
import { Separator } from "../components/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/tabs"
import { Text } from "../components/text"
import { useBoardCopy } from "../../.storybook/locale"

// Manifest copy verbatim; web-rendered board only — no native claim.
const meta: Meta = { title: "Primitives/Display" }
export default meta
type Story = StoryObj

export const Cards: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("Invoice 1042", "فاتورة 1042")}</CardTitle>
            <CardDescription>{t("Due in 7 days", "تستحق خلال 7 أيام")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Text>{t("Due in 7 days", "تستحق خلال 7 أيام")}</Text>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("Invoice 1042", "فاتورة 1042")}</CardTitle>
            <CardDescription>{t("Due in 7 days", "تستحق خلال 7 أيام")}</CardDescription>
          </CardHeader>
          <CardFooter>
            <Text>{t("View invoice", "عرض الفاتورة")}</Text>
          </CardFooter>
        </Card>
      </View>
    )
  },
}

export const Separators: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Text>{t("Above", "أعلاه")}</Text>
        <Separator />
        <Text>{t("Below", "أسفله")}</Text>
        <View className="flex h-8 flex-row items-center gap-4">
          <Text>{t("Above", "أعلاه")}</Text>
          <Separator orientation="vertical" />
          <Text>{t("Below", "أسفله")}</Text>
        </View>
      </View>
    )
  },
}

export const TabsBoard: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-6">
        <Tabs onValueChange={() => {}} value="overview">
          <TabsList>
            <TabsTrigger value="overview"><Text>{t("Overview", "نظرة عامة")}</Text></TabsTrigger>
            <TabsTrigger value="activity"><Text>{t("Activity", "النشاط")}</Text></TabsTrigger>
            <TabsTrigger value="settings" disabled><Text>{t("Settings", "الإعدادات")}</Text></TabsTrigger>
          </TabsList>
          <TabsContent value="overview"><Text>{t("Summary", "الملخص")}</Text></TabsContent>
        </Tabs>
        <Tabs onValueChange={() => {}} value="activity">
          <TabsList>
            <TabsTrigger value="overview"><Text>{t("Overview", "نظرة عامة")}</Text></TabsTrigger>
            <TabsTrigger value="activity"><Text>{t("Activity", "النشاط")}</Text></TabsTrigger>
          </TabsList>
          <TabsContent value="activity"><Text>{t("Recent events", "الأحداث الأخيرة")}</Text></TabsContent>
        </Tabs>
      </View>
    )
  },
}

export const Icons: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-row items-center gap-4" accessibilityLabel={t("Search", "بحث")}>
        <Icon as={Search} size={16} />
        <Icon as={Search} size={24} />
        <Icon as={Search} size={32} />
        <Text>{t("Search", "بحث")}</Text>
      </View>
    )
  },
}

export const AnimatedView: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <NativeOnlyAnimatedView>
        <Text>{t("Animated container", "حاوية متحركة")}</Text>
      </NativeOnlyAnimatedView>
    )
  },
}

export const TextVariants: Story = {
  render: () => {
    const t = useBoardCopy()
    const body = t("The quick brown fox.", "نص عربي للمعاينة.")
    return (
      <View className="flex flex-col gap-2">
        <Text>{body}</Text>
        <Text variant="h1">{body}</Text>
        <Text variant="h2">{body}</Text>
        <Text variant="h3">{body}</Text>
        <Text variant="h4">{body}</Text>
        <Text variant="p">{body}</Text>
        <Text variant="blockquote">{body}</Text>
        <Text variant="code">{body}</Text>
        <Text variant="lead">{body}</Text>
        <Text variant="large">{body}</Text>
        <Text variant="small">{body}</Text>
        <Text variant="muted">{body}</Text>
      </View>
    )
  },
}
