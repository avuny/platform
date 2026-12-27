import type { Meta, StoryObj } from "@storybook/react-vite"
import { View } from "react-native"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "../components/alert-dialog"
import { Button } from "../components/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "../components/dialog"
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup,
  DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "../components/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "../components/popover"
import { Text } from "../components/text"
import { Tooltip, TooltipContent, TooltipTrigger } from "../components/tooltip"
import { useBoardCopy } from "../../.storybook/locale"

// Manifest copy verbatim; open states render via defaultOpen where
// the primitive supports it. Web-rendered board only — no native claim.
const meta: Meta = { title: "Primitives/Overlays" }
export default meta
type Story = StoryObj


// @rn-primitives Popover/Tooltip/DropdownMenu roots are uncontrolled
// (no open/defaultOpen prop), so the open board state is reached by
// clicking the second trigger in a play function.
async function clickLastTrigger(canvasElement: HTMLElement, labels: string[]) {
  const candidates = [...canvasElement.querySelectorAll("*")].filter(
    (el) => el.children.length === 0 && labels.includes(el.textContent?.trim() ?? ""),
  )
  const target = candidates[candidates.length - 1]
  target?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  await new Promise((resolve) => setTimeout(resolve, 300))
}

export const Dialogs: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Dialog>
          <DialogTrigger asChild>
            <Button><Text>{t("Edit profile", "تعديل الملف الشخصي")}</Text></Button>
          </DialogTrigger>
        </Dialog>
        <Dialog defaultOpen>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("Edit profile", "تعديل الملف الشخصي")}</DialogTitle>
              <DialogDescription>{t("Update your display name.", "حدّث اسم العرض.")}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline"><Text>{t("Close", "إغلاق")}</Text></Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </View>
    )
  },
}

export const AlertDialogs: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive"><Text>{t("Delete", "حذف")}</Text></Button>
          </AlertDialogTrigger>
        </AlertDialog>
        <AlertDialog defaultOpen>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("Delete item?", "حذف العنصر؟")}</AlertDialogTitle>
              <AlertDialogDescription>{t("This cannot be undone.", "لا يمكن التراجع عن هذا الإجراء.")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel><Text>{t("Cancel", "إلغاء")}</Text></AlertDialogCancel>
              <AlertDialogAction><Text>{t("Delete", "حذف")}</Text></AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </View>
    )
  },
}

export const Popovers: Story = {
  play: async ({ canvasElement }) => clickLastTrigger(canvasElement, ["Details", "التفاصيل"]),
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline"><Text>{t("Details", "التفاصيل")}</Text></Button>
          </PopoverTrigger>
        </Popover>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline"><Text>{t("Details", "التفاصيل")}</Text></Button>
          </PopoverTrigger>
          <PopoverContent>
            <Text>{t("Ships from Cairo warehouse.", "يُشحن من مستودع القاهرة.")}</Text>
          </PopoverContent>
        </Popover>
      </View>
    )
  },
}

export const Tooltips: Story = {
  play: async ({ canvasElement }) => clickLastTrigger(canvasElement, ["Help", "مساعدة"]),
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost"><Text>{t("Help", "مساعدة")}</Text></Button>
          </TooltipTrigger>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost"><Text>{t("Help", "مساعدة")}</Text></Button>
          </TooltipTrigger>
          <TooltipContent>
            <Text>{t("Tax is included.", "الضريبة مشمولة.")}</Text>
          </TooltipContent>
        </Tooltip>
      </View>
    )
  },
}

export const DropdownMenus: Story = {
  play: async ({ canvasElement }) => clickLastTrigger(canvasElement, ["Actions", "إجراءات"]),
  render: () => {
    const t = useBoardCopy()
    return (
      <View className="flex flex-col gap-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline"><Text>{t("Actions", "إجراءات")}</Text></Button>
          </DropdownMenuTrigger>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline"><Text>{t("Actions", "إجراءات")}</Text></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>{t("Invoice", "الفاتورة")}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem>
                <Text>{t("Edit", "تعديل")}</Text>
                <DropdownMenuShortcut>{t("⌘E", "⌘E")}</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem><Text>{t("Duplicate", "تكرار")}</Text></DropdownMenuItem>
              <DropdownMenuItem variant="destructive"><Text>{t("Delete", "حذف")}</Text></DropdownMenuItem>
              <DropdownMenuItem disabled><Text>{t("Refund", "استرداد")}</Text></DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked onCheckedChange={() => {}}>
              <Text>{t("Email receipt", "إيصال بالبريد")}</Text>
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={false} onCheckedChange={() => {}}>
              <Text>{t("Print receipt", "طباعة الإيصال")}</Text>
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup value="cash" onValueChange={() => {}}>
              <DropdownMenuRadioItem value="cash"><Text>{t("Cash", "نقداً")}</Text></DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="card"><Text>{t("Card", "بطاقة")}</Text></DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><Text>{t("More", "المزيد")}</Text></DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem><Text>{t("Archive", "أرشفة")}</Text></DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
    )
  },
}
