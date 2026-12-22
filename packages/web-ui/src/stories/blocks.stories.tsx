import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { Calculator } from "../blocks/calculator/calculator"
import { AsyncCombobox } from "../blocks/form/async-combobox"
import Loading from "../blocks/loading/loading"
import { StepAlert } from "../blocks/multi-step/ui/step-alert"
import { StepProgress } from "../blocks/multi-step/ui/step-progress"
import { StatusProgress } from "../blocks/ui/status-progress"
import { useBoardCopy } from "../../.storybook/locale"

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
