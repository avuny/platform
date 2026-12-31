import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../components/alert-dialog"
import { Button } from "../components/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../components/command"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../components/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "../components/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../components/sheet"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "../components/sidebar"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../components/tooltip"
import { UiLabelsProvider } from "../providers/ui-labels-provider"
import { useBoardCopy } from "../../.storybook/locale"

const meta: Meta = { title: "Primitives/Overlays" }
export default meta
type Story = StoryObj

export const Dialogs: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <UiLabelsProvider closeLabel={t("Close", "إغلاق")}>
      <div className="flex flex-wrap gap-2">
        <Dialog>
          <DialogTrigger render={<Button />}>
            {t("Open dialog", "فتح الحوار")}
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("Edit customer", "تعديل العميل")}</DialogTitle>
              <DialogDescription>
                {t("Changes apply to new invoices.", "تسري التغييرات على الفواتير الجديدة.")}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter showCloseButton>
              <Button>{t("Save", "حفظ")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="destructive" />}>
            {t("Delete…", "حذف…")}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("Delete invoice?", "حذف الفاتورة؟")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("This cannot be undone.", "لا يمكن التراجع عن هذا.")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("Cancel", "إلغاء")}</AlertDialogCancel>
              <AlertDialogAction>{t("Delete", "حذف")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Sheet>
          <SheetTrigger render={<Button variant="outline" />}>
            {t("Open sheet", "فتح اللوحة")}
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>{t("Filters", "عوامل التصفية")}</SheetTitle>
              <SheetDescription>
                {t("Narrow the list.", "تضييق القائمة.")}
              </SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
      </div>
      </UiLabelsProvider>
    )
  },
}

export const MenusAndSelect: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <TooltipProvider>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              {t("Actions", "إجراءات")}
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>{t("Invoice", "الفاتورة")}</DropdownMenuLabel>
              <DropdownMenuItem>{t("Duplicate", "تكرار")}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                {t("Delete", "حذف")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Popover>
            <PopoverTrigger render={<Button variant="outline" />}>
              {t("Details", "التفاصيل")}
            </PopoverTrigger>
            <PopoverContent>
              <PopoverHeader>
                <PopoverTitle>{t("Balance", "الرصيد")}</PopoverTitle>
                <PopoverDescription className="tabular-nums">
                  EGP 12,500.00
                </PopoverDescription>
              </PopoverHeader>
            </PopoverContent>
          </Popover>
          <Select defaultValue="egp">
            <SelectTrigger aria-label={t("Currency", "العملة")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="egp">EGP</SelectItem>
              <SelectItem value="usd">USD</SelectItem>
            </SelectContent>
          </Select>
          <Tooltip>
            <TooltipTrigger render={<Button variant="ghost" />}>
              {t("Hover me", "مرّر فوقي")}
            </TooltipTrigger>
            <TooltipContent>{t("Tooltip text", "نص التلميح")}</TooltipContent>
          </Tooltip>
        </div>
      </TooltipProvider>
    )
  },
}

export const CommandPalette: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <Command className="max-w-sm rounded-lg border">
        <CommandInput placeholder={t("Search…", "بحث…")} />
        <CommandList>
          <CommandEmpty>{t("No results.", "لا نتائج.")}</CommandEmpty>
          <CommandGroup heading={t("Create", "إنشاء")}>
            <CommandItem>{t("New invoice", "فاتورة جديدة")}</CommandItem>
            <CommandItem>{t("New customer", "عميل جديد")}</CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    )
  },
}

export const SidebarShell: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <UiLabelsProvider
        closeLabel={t("Close", "إغلاق")}
        sidebarTitle={t("Sidebar", "الشريط الجانبي")}
        sidebarDescription={t(
          "Displays the mobile sidebar.",
          "يعرض الشريط الجانبي للجوال."
        )}
        toggleSidebarLabel={t("Toggle Sidebar", "تبديل الشريط الجانبي")}
      >
      <SidebarProvider>
        <Sidebar>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>{t("Sales", "المبيعات")}</SidebarGroupLabel>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton isActive>
                    {t("Invoices", "الفواتير")}
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton>{t("Customers", "العملاء")}</SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <SidebarInset className="p-4">
          <SidebarTrigger />
          <p className="text-sm">{t("Content area", "منطقة المحتوى")}</p>
        </SidebarInset>
      </SidebarProvider>
      </UiLabelsProvider>
    )
  },
}
