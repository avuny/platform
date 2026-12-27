import type { Meta, StoryObj } from "@storybook/react-vite"
import { View } from "react-native"
import { Checkbox } from "../components/checkbox"
import { Input } from "../components/input"
import { Label } from "../components/label"
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "../components/select"
import { Switch } from "../components/switch"
import { Text } from "../components/text"
import { Textarea } from "../components/textarea"
import { useBoardCopy } from "../../.storybook/locale"

// Manifest copy verbatim; web-rendered board only — no native claim.
const meta: Meta = { title: "Primitives/Forms" }
export default meta
type Story = StoryObj

export const Inputs: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <View className="flex flex-col gap-2">
          <Label><Text>{t("Email", "البريد الإلكتروني")}</Text></Label>
          <Input placeholder={t("name@company.com", "name@company.com")} />
        </View>
        <Input value={t("layla@company.com", "layla@company.com")} />
        <Input value={t("layla@company.com", "layla@company.com")} editable={false} />
      </View>
    )
  },
}

export const Textareas: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <View className="flex flex-col gap-2">
          <Label><Text>{t("Notes", "ملاحظات")}</Text></Label>
          <Textarea placeholder={t("Add a note", "أضف ملاحظة")} />
        </View>
        <Textarea value={t("Deliver after 6 pm.", "التوصيل بعد الساعة 6 مساءً.")} />
        <Textarea value={t("Deliver after 6 pm.", "التوصيل بعد الساعة 6 مساءً.")} editable={false} />
      </View>
    )
  },
}

export const Labels: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Label><Text>{t("Warehouse", "المستودع")}</Text></Label>
        <Label disabled><Text>{t("Warehouse", "المستودع")}</Text></Label>
      </View>
    )
  },
}

export const Checkboxes: Story = {
  render: () => {
    const t = useBoardCopy()
    const label = t("Email me a receipt", "أرسل لي إيصالاً بالبريد")
    return (
      <View className="flex flex-col gap-4">
        {[false, true].map((checked) => (
          <View key={String(checked)} className="flex flex-row items-center gap-2">
            <Checkbox checked={checked} onCheckedChange={() => {}} />
            <Text>{label}</Text>
          </View>
        ))}
        {[false, true].map((checked) => (
          <View key={`d-${String(checked)}`} className="flex flex-row items-center gap-2">
            <Checkbox checked={checked} disabled onCheckedChange={() => {}} />
            <Text>{label}</Text>
          </View>
        ))}
      </View>
    )
  },
}

export const Switches: Story = {
  render: () => {
    const t = useBoardCopy()
    const label = t("Notifications", "الإشعارات")
    return (
      <View className="flex flex-col gap-4">
        {[false, true].map((checked) => (
          <View key={String(checked)} className="flex flex-row items-center gap-2">
            <Switch checked={checked} onCheckedChange={() => {}} />
            <Text>{label}</Text>
          </View>
        ))}
        {[false, true].map((checked) => (
          <View key={`d-${String(checked)}`} className="flex flex-row items-center gap-2">
            <Switch checked={checked} disabled onCheckedChange={() => {}} />
            <Text>{label}</Text>
          </View>
        ))}
      </View>
    )
  },
}

export const Selects: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Label><Text>{t("Company", "الشركة")}</Text></Label>
        <Select>
          <SelectTrigger>
            <SelectValue placeholder={t("Choose a company", "اختر شركة")} />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>{t("Active companies", "الشركات النشطة")}</SelectLabel>
              <SelectItem value="acme" label={t("Acme Trading", "شركة الأفق للتجارة")}></SelectItem>
              <SelectItem value="nile" label={t("Nile Supplies", "النيل للتوريدات")}></SelectItem>
              <SelectItem value="closed" label={t("Closed branch", "فرع مغلق")} disabled></SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select value={{ value: "acme", label: t("Acme Trading", "شركة الأفق للتجارة") }}>
          <SelectTrigger>
            <SelectValue placeholder={t("Choose a company", "اختر شركة")} />
          </SelectTrigger>
        </Select>
        <Select disabled>
          <SelectTrigger>
            <SelectValue placeholder={t("Choose a company", "اختر شركة")} />
          </SelectTrigger>
        </Select>
      </View>
    )
  },
}
