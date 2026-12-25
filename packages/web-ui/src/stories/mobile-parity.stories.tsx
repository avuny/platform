import type { Meta, StoryObj } from "@storybook/react-vite"
import { Checkbox } from "../components/checkbox"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../components/dropdown-menu"
import { Input } from "../components/input"
import { Label } from "../components/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../components/select"
import { Separator } from "../components/separator"
import { Switch } from "../components/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/tabs"
import { Textarea } from "../components/textarea"
import { Button } from "../components/button"
import { useBoardCopy } from "../../.storybook/locale"

// Mobile parity board (issue #114): the board-manifest states
// (packages/mobile-ui/src/board/board-manifest.ts) that no other
// story photographs, rendered with the manifest's exact EN/AR
// copy on the web counterparts. This is a web capture surface
// only — it claims no native rendering; the native board stays
// #65, parked on decision 4. Overlays are default-open so a
// capture shows the state instead of a closed trigger.
const meta: Meta = { title: "Primitives/Mobile parity" }
export default meta
type Story = StoryObj

export const DisabledAndInvalidStates: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex max-w-sm flex-col gap-4">
        <div className="flex items-center gap-2">
          <Checkbox id="parity-checkbox-unchecked" />
          <Label htmlFor="parity-checkbox-unchecked">
            {t("Email me a receipt", "أرسل لي إيصالاً بالبريد")}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="parity-checkbox-disabled" disabled defaultChecked />
          <Label htmlFor="parity-checkbox-disabled">
            {t("Email me a receipt", "أرسل لي إيصالاً بالبريد")}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="parity-switch-off" />
          <Label htmlFor="parity-switch-off">
            {t("Notifications", "الإشعارات")}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="parity-switch-disabled" disabled defaultChecked />
          <Label htmlFor="parity-switch-disabled">
            {t("Notifications", "الإشعارات")}
          </Label>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="parity-input-disabled">
            {t("Email", "البريد الإلكتروني")}
          </Label>
          <Input
            id="parity-input-disabled"
            disabled
            defaultValue="layla@company.com"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="parity-textarea-invalid">
            {t("Notes", "ملاحظات")}
          </Label>
          <Textarea
            id="parity-textarea-invalid"
            aria-invalid
            defaultValue={t("Deliver after 6 pm.", "التوصيل بعد الساعة 6 مساءً.")}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="parity-textarea-disabled">
            {t("Notes", "ملاحظات")}
          </Label>
          <Textarea
            id="parity-textarea-disabled"
            disabled
            placeholder={t("Add a note", "أضف ملاحظة")}
          />
        </div>
        <div className="group" data-disabled="true">
          <Label>{t("Warehouse", "المستودع")}</Label>
        </div>
        <div className="flex h-8 items-center gap-3 text-sm">
          <span>{t("Above", "أعلاه")}</span>
          <Separator orientation="vertical" />
          <span>{t("Below", "أسفله")}</span>
        </div>
        <Tabs defaultValue="activity">
          <TabsList>
            <TabsTrigger value="overview">
              {t("Overview", "نظرة عامة")}
            </TabsTrigger>
            <TabsTrigger value="activity">
              {t("Activity", "النشاط")}
            </TabsTrigger>
            <TabsTrigger value="settings" disabled>
              {t("Settings", "الإعدادات")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            {t("Summary", "الملخص")}
          </TabsContent>
          <TabsContent value="activity">
            {t("Recent events", "الأحداث الأخيرة")}
          </TabsContent>
        </Tabs>
      </div>
    )
  },
}

export const DropdownCompoundStates: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex min-h-96 items-start">
        <DropdownMenu defaultOpen>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            {t("Actions", "إجراءات")}
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("Invoice", "الفاتورة")}</DropdownMenuLabel>
              <DropdownMenuItem>
                {t("Edit", "تعديل")}
                <DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem>{t("Duplicate", "تكرار")}</DropdownMenuItem>
              <DropdownMenuItem disabled>
                {t("Refund", "استرداد")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked>
              {t("Email receipt", "إيصال بالبريد")}
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem>
              {t("Print receipt", "طباعة الإيصال")}
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup value="cash">
              <DropdownMenuRadioItem value="cash">
                {t("Cash", "نقداً")}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="card">
                {t("Card", "بطاقة")}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuSub defaultOpen>
              <DropdownMenuSubTrigger>
                {t("More", "المزيد")}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem>{t("Archive", "أرشفة")}</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuItem variant="destructive">
              {t("Delete", "حذف")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )
  },
}

export const SelectCompoundStates: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex min-h-96 max-w-sm flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label>{t("Company", "الشركة")}</Label>
          <Select defaultOpen defaultValue="acme">
            <SelectTrigger aria-label={t("Company", "الشركة")}>
              <SelectValue
                placeholder={t("Choose a company", "اختر شركة")}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>
                  {t("Active companies", "الشركات النشطة")}
                </SelectLabel>
                <SelectItem value="acme">
                  {t("Acme Trading", "شركة الأفق للتجارة")}
                </SelectItem>
                <SelectItem value="nile">
                  {t("Nile Supplies", "النيل للتوريدات")}
                </SelectItem>
              </SelectGroup>
              <SelectSeparator />
              <SelectItem value="closed" disabled>
                {t("Closed branch", "فرع مغلق")}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label>{t("Company", "الشركة")}</Label>
          <Select disabled>
            <SelectTrigger aria-label={t("Company", "الشركة")}>
              <SelectValue
                placeholder={t("Choose a company", "اختر شركة")}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="acme">
                {t("Acme Trading", "شركة الأفق للتجارة")}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    )
  },
}
