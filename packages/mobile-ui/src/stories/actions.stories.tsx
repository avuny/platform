import type { Meta, StoryObj } from "@storybook/react-vite"
import { View } from "react-native"
import { Badge } from "../components/badge"
import { Button } from "../components/button"
import { Text } from "../components/text"
import { useBoardCopy } from "../../.storybook/locale"

// Mobile board stories (issue #65 slice): manifest copy verbatim
// (src/board/board-manifest.ts), every state the manifest names.
// Web-rendered via react-native-web + Uniwind — no native claim.
const meta: Meta = { title: "Primitives/Actions" }
export default meta
type Story = StoryObj

export const Buttons: Story = {
  render: () => {
    const t = useBoardCopy()
    const label = t("Save changes", "حفظ التغييرات")
    return (
      <View className="flex flex-col gap-4">
        <View className="flex flex-row flex-wrap items-center gap-2">
          <Button>
            <Text>{label}</Text>
          </Button>
          <Button variant="secondary">
            <Text>{label}</Text>
          </Button>
          <Button variant="outline">
            <Text>{label}</Text>
          </Button>
          <Button variant="ghost">
            <Text>{label}</Text>
          </Button>
          <Button variant="destructive">
            <Text>{label}</Text>
          </Button>
          <Button variant="link">
            <Text>{label}</Text>
          </Button>
          <Button disabled>
            <Text>{label}</Text>
          </Button>
        </View>
        <View className="flex flex-row flex-wrap items-center gap-2">
          <Button size="sm">
            <Text>{label}</Text>
          </Button>
          <Button size="lg">
            <Text>{label}</Text>
          </Button>
          <Button size="icon">
            <Text>+</Text>
          </Button>
        </View>
      </View>
    )
  },
}

export const Badges: Story = {
  render: () => {
    const t = useBoardCopy()
    const label = t("Paid", "مدفوع")
    return (
      <View className="flex flex-row flex-wrap gap-2">
        <Badge>
          <Text>{label}</Text>
        </Badge>
        <Badge variant="secondary">
          <Text>{label}</Text>
        </Badge>
        <Badge variant="destructive">
          <Text>{label}</Text>
        </Badge>
        <Badge variant="outline">
          <Text>{label}</Text>
        </Badge>
      </View>
    )
  },
}
