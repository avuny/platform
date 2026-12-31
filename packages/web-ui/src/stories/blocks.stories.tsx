import type { Meta, StoryObj } from "@storybook/react-vite"
import { useContext, useState } from "react"
import { Calculator } from "../blocks/calculator/calculator"
import { AsyncCombobox } from "../blocks/form/async-combobox"
import Loading from "../blocks/loading/loading"
import { StepAlert } from "../blocks/multi-step/ui/step-alert"
import { StepProgress } from "../blocks/multi-step/ui/step-progress"
import { StatusProgress } from "../blocks/ui/status-progress"
import { BoardLocaleContext, useBoardCopy } from "../../.storybook/locale"
import { SidebarProvider, SidebarTrigger } from "../components/sidebar"
import { UiLabelsProvider } from "../providers/ui-labels-provider"
import { AppSidebar } from "../blocks/app-sidebar/app-sidebar"
import { SidebarUserMenu } from "../blocks/app-sidebar/sidebar-user-menu"
import { WorkspaceSwitcher } from "../blocks/app-sidebar/workspace-switcher"

const meta: Meta = { title: "Blocks" }
export default meta
type Story = StoryObj

export const CalculatorBlock: Story = {
  render: () => {
    const t = useBoardCopy()
    const [applied, setApplied] = useState<string | null>(null)
    return (
      <div className="flex max-w-sm flex-col gap-2">
        <Calculator
          initialExpression="1250*1.14"
          copy={{
            title: t("Calculator", "الحاسبة"),
            expressionLabel: t("Expression", "التعبير"),
            resultLabel: t("Result", "النتيجة"),
            apply: t("Apply", "تطبيق"),
            cancel: t("Cancel", "إلغاء"),
            clear: t("Clear", "مسح"),
            backspace: t("Backspace", "حذف"),
            errors: {
              fallback: t("Invalid expression", "تعبير غير صحيح"),
              "divide-by-zero": t("Cannot divide by zero", "لا يمكن القسمة على صفر"),
              "empty-expression": t("Enter an expression", "أدخل تعبيرًا"),
            },
          }}
          onApply={setApplied}
          onCancel={() => setApplied(null)}
        />
        {applied ? (
          <p className="text-sm text-muted-foreground">
            {t("Applied", "تم التطبيق")}: {applied}
          </p>
        ) : null}
      </div>
    )
  },
}

export const AsyncComboboxBlock: Story = {
  render: () => {
    const t = useBoardCopy()
    const [value, setValue] = useState<string | null>("acme")
    const options = [
      { id: "acme", name: t("Acme Trading", "شركة الأفق للتجارة") },
      { id: "nile", name: t("Nile Supplies", "النيل للتوريدات"), depth: 1 },
    ]
    return (
      <div className="max-w-sm">
        <AsyncCombobox
          value={value}
          onValueChange={setValue}
          placeholder={t("Search customers…", "ابحث عن عميل…")}
          copy={{
            loading: t("Loading…", "جارٍ التحميل…"),
            loadingMore: t("Loading more…", "جارٍ تحميل المزيد…"),
            empty: t("No customers found.", "لا يوجد عملاء."),
            error: t("Could not load.", "تعذر التحميل."),
            retry: t("Retry", "إعادة المحاولة"),
          }}
          source={{
            options,
            isLoading: false,
            isSearching: false,
            isError: false,
            hasNextPage: false,
            isFetchingNextPage: false,
            fetchNextPage: () => {},
            retry: () => {},
            search: "",
            onSearchChange: () => {},
            onOpenChange: () => {},
          }}
        />
      </div>
    )
  },
}

export const ProgressBlocks: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex max-w-xl flex-col gap-6">
        <StatusProgress
          ariaLabel={t("Invoice status", "حالة الفاتورة")}
          currentIndex={1}
          steps={[
            { key: "draft", label: t("Draft", "مسودة") },
            { key: "sent", label: t("Sent", "مرسلة") },
            { key: "paid", label: t("Paid", "مدفوعة") },
          ]}
        />
        <StatusProgress
          ariaLabel={t("Cancelled invoice status", "حالة فاتورة ملغاة")}
          currentIndex={0}
          stopped
          steps={[
            { key: "draft", label: t("Draft", "مسودة") },
            { key: "sent", label: t("Sent", "مرسلة") },
            { key: "paid", label: t("Paid", "مدفوعة") },
          ]}
        />
        <StepProgress
          current={2}
          total={3}
          label={t("Step 2 of 3", "الخطوة 2 من 3")}
        />
        <StepAlert
          message={t(
            "Fix the highlighted fields before continuing.",
            "صحّح الحقول المميزة قبل المتابعة."
          )}
        />
        <Loading />
      </div>
    )
  },
}

// Issue #65 cure train: photographs the sidebar-border/accent class
// swap on WorkspaceSwitcher + SidebarUserMenu (header/footer) with a
// nav group between them, in EN/AR x dark/light board globals.
export const AppSidebarBlock: Story = {
  render: () => {
    const t = useBoardCopy()
    const locale = useContext(BoardLocaleContext)
    const [workspaceId, setWorkspaceId] = useState("acme")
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
        <div className="flex h-[calc(100svh-3rem)] overflow-hidden rounded-lg border border-border">
          <AppSidebar
            collapsible="none"
            dir={locale === "ar" ? "rtl" : "ltr"}
            navLabel={t("Main navigation", "التنقل الرئيسي")}
            currentPath="/invoices"
            header={
              <WorkspaceSwitcher
                workspaces={[
                  {
                    id: "acme",
                    name: t("Acme Trading", "شركة الأفق للتجارة"),
                    description: t("Growth plan", "خطة النمو"),
                  },
                  {
                    id: "nile",
                    name: t("Nile Supplies", "النيل للتوريدات"),
                    description: t("Starter plan", "الخطة الأساسية"),
                  },
                ]}
                activeId={workspaceId}
                onSelect={setWorkspaceId}
                labels={{
                  switchWorkspace: t("Switch workspace", "تبديل مساحة العمل"),
                  searchPlaceholder: t(
                    "Search workspaces…",
                    "ابحث عن مساحات العمل…"
                  ),
                  empty: t("No workspace found.", "لا توجد مساحة عمل."),
                  create: t("Create workspace", "إنشاء مساحة عمل"),
                }}
              />
            }
            sections={[
              {
                id: "main",
                label: t("Main", "الرئيسية"),
                items: [
                  {
                    id: "dashboard",
                    label: t("Dashboard", "لوحة التحكم"),
                    href: "/dashboard",
                  },
                  {
                    id: "invoices",
                    label: t("Invoices", "الفواتير"),
                    href: "/invoices",
                    badge: { count: 3 },
                  },
                  {
                    id: "customers",
                    label: t("Customers", "العملاء"),
                    href: "/customers",
                  },
                ],
              },
            ]}
            footer={
              <SidebarUserMenu
                user={{
                  name: t("Ada Lovelace", "ليلى حسن"),
                  email: "ada@example.com",
                }}
                actions={[
                  {
                    id: "settings",
                    label: t("Settings", "الإعدادات"),
                    href: "/settings",
                  },
                  {
                    id: "sign-out",
                    label: t("Sign out", "تسجيل الخروج"),
                    destructive: true,
                    separatorBefore: true,
                  },
                ]}
              />
            }
          />
          <div className="flex-1 p-6 text-sm text-muted-foreground">
            {t("Workspace content", "محتوى مساحة العمل")}
          </div>
        </div>
      </SidebarProvider>
      </UiLabelsProvider>
    )
  },
}

// Issue #371: contained mode docks the panel inside the provider
// wrapper, below host chrome rendered above it. The header bar here
// is host chrome outside the provider; the panel must start below it
// in EN/AR x dark/light. Sidebar labels come from UiLabelsProvider
// (required, no English fallback).
export const AppSidebarContained: Story = {
  render: () => {
    const t = useBoardCopy()
    const locale = useContext(BoardLocaleContext)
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
        <div
          data-host-header=""
          className="flex h-12 items-center rounded-t-lg border border-border bg-card px-4 text-sm font-medium text-card-foreground"
        >
          {t("Host header", "ترويسة المضيف")}
        </div>
        <SidebarProvider className="h-[calc(100svh-8rem)] min-h-0 overflow-hidden rounded-b-lg border border-t-0 border-border">
          <AppSidebar
            contained
            dir={locale === "ar" ? "rtl" : "ltr"}
            navLabel={t("Main navigation", "التنقل الرئيسي")}
            currentPath="/invoices"
            header={
              <div className="px-2 py-1 text-sm font-semibold">
                {t("Acme Trading", "شركة الأفق للتجارة")}
              </div>
            }
            sections={[
              {
                id: "main",
                label: t("Main", "الرئيسية"),
                items: [
                  {
                    id: "dashboard",
                    label: t("Dashboard", "لوحة التحكم"),
                    href: "/dashboard",
                  },
                  {
                    id: "invoices",
                    label: t("Invoices", "الفواتير"),
                    href: "/invoices",
                    badge: { count: 3 },
                  },
                  {
                    id: "customers",
                    label: t("Customers", "العملاء"),
                    href: "/customers",
                  },
                ],
              },
            ]}
          />
          <div className="flex-1 p-6 text-sm text-muted-foreground">
            <SidebarTrigger />
            <p className="mt-4">
              {t("Workspace content", "محتوى مساحة العمل")}
            </p>
          </div>
        </SidebarProvider>
      </UiLabelsProvider>
    )
  },
}
