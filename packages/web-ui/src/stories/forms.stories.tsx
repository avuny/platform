import type { Meta, StoryObj } from "@storybook/react-vite"
import { Checkbox } from "../components/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../components/field"
import { Input } from "../components/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "../components/input-group"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "../components/input-otp"
import { Label } from "../components/label"
import {
  NativeSelect,
  NativeSelectOption,
} from "../components/native-select"
import { Switch } from "../components/switch"
import { Textarea } from "../components/textarea"
import { useBoardCopy } from "../../.storybook/locale"

const meta: Meta = { title: "Primitives/Forms" }
export default meta
type Story = StoryObj

export const TextFields: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <FieldGroup className="max-w-sm">
        <Field>
          <FieldLabel htmlFor="board-name">
            {t("Customer name", "اسم العميل")}
          </FieldLabel>
          <Input
            id="board-name"
            placeholder={t("Acme Trading", "شركة الأفق للتجارة")}
          />
          <FieldDescription>
            {t("Shown on invoices.", "يظهر في الفواتير.")}
          </FieldDescription>
        </Field>
        <Field data-invalid>
          <FieldLabel htmlFor="board-email">
            {t("Email", "البريد الإلكتروني")}
          </FieldLabel>
          <Input id="board-email" aria-invalid defaultValue="not-an-email" />
          <FieldError>{t("Enter a valid email.", "أدخل بريدًا صحيحًا.")}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="board-notes">{t("Notes", "ملاحظات")}</FieldLabel>
          <Textarea id="board-notes" placeholder={t("Optional", "اختياري")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="board-amount">{t("Amount", "المبلغ")}</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>EGP</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput id="board-amount" defaultValue="1,250.00" />
          </InputGroup>
        </Field>
      </FieldGroup>
    )
  },
}

export const Choices: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex max-w-sm flex-col gap-4">
        <div className="flex items-center gap-2">
          <Checkbox id="board-tax" defaultChecked />
          <Label htmlFor="board-tax">{t("Taxable", "خاضع للضريبة")}</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="board-active" defaultChecked />
          <Label htmlFor="board-active">{t("Active", "نشط")}</Label>
        </div>
        <NativeSelect aria-label={t("Currency", "العملة")} defaultValue="egp">
          <NativeSelectOption value="egp">EGP</NativeSelectOption>
          <NativeSelectOption value="usd">USD</NativeSelectOption>
          <NativeSelectOption value="sar">SAR</NativeSelectOption>
        </NativeSelect>
        <InputOTP maxLength={6} aria-label={t("One-time code", "رمز التحقق")}>
          <InputOTPGroup>
            <InputOTPSlot index={0} />
            <InputOTPSlot index={1} />
            <InputOTPSlot index={2} />
          </InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup>
            <InputOTPSlot index={3} />
            <InputOTPSlot index={4} />
            <InputOTPSlot index={5} />
          </InputOTPGroup>
        </InputOTP>
      </div>
    )
  },
}
