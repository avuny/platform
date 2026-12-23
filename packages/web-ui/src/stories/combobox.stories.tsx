import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "../components/combobox"
import { Field, FieldLabel } from "../components/field"
import { useBoardCopy } from "../../.storybook/locale"

const meta: Meta = { title: "Primitives/Combobox" }
export default meta
type Story = StoryObj

type Option = { id: string; name: string }

function CustomerCombobox({ disabled = false }: { disabled?: boolean }) {
  const t = useBoardCopy()
  const options: Option[] = [
    { id: "acme", name: t("Acme Trading", "شركة الأفق للتجارة") },
    { id: "nile", name: t("Nile Supplies", "النيل للتوريدات") },
    { id: "delta", name: t("Delta Foods", "دلتا للأغذية") },
  ]
  const [value, setValue] = useState<Option | null>(options[0] ?? null)
  return (
    <Field className="max-w-sm">
      <FieldLabel htmlFor="board-customer">
        {t("Customer", "العميل")}
      </FieldLabel>
      <Combobox
        items={options}
        value={value}
        onValueChange={setValue}
        itemToStringLabel={(option) => option.name}
        isItemEqualToValue={(a, b) => a.id === b.id}
        disabled={disabled}
      >
        <ComboboxInput
          id="board-customer"
          placeholder={t("Search customers…", "ابحث عن عميل…")}
          showClear
          triggerLabel={t("Show options", "إظهار الخيارات")}
        />
        <ComboboxContent>
          <ComboboxEmpty>
            {t("No customers found.", "لا يوجد عملاء.")}
          </ComboboxEmpty>
          <ComboboxList>
            {(option: Option) => (
              <ComboboxItem key={option.id} value={option}>
                {option.name}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  )
}

export const Default: Story = { render: () => <CustomerCombobox /> }
export const Disabled: Story = { render: () => <CustomerCombobox disabled /> }
