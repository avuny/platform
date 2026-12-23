import type { Meta, StoryObj } from "@storybook/react-vite"
import { Badge } from "../components/badge"
import { Button } from "../components/button"
import { Kbd, KbdGroup } from "../components/kbd"
import { Separator } from "../components/separator"
import { Skeleton } from "../components/skeleton"
import { Spinner } from "../components/spinner"
import { useBoardCopy } from "../../.storybook/locale"

const meta: Meta = { title: "Primitives/Actions" }
export default meta
type Story = StoryObj

export const Buttons: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button>{t("Save changes", "حفظ التغييرات")}</Button>
          <Button variant="secondary">{t("Secondary", "ثانوي")}</Button>
          <Button variant="outline">{t("Outline", "محدّد")}</Button>
          <Button variant="ghost">{t("Ghost", "شفاف")}</Button>
          <Button variant="destructive">{t("Delete", "حذف")}</Button>
          <Button variant="link">{t("Link", "رابط")}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs">xs</Button>
          <Button size="sm">sm</Button>
          <Button>{t("Default", "افتراضي")}</Button>
          <Button size="lg">lg</Button>
          <Button loading>{t("Saving", "جارٍ الحفظ")}</Button>
          <Button disabled>{t("Disabled", "معطّل")}</Button>
        </div>
      </div>
    )
  },
}

export const Badges: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex flex-wrap gap-2">
        <Badge>{t("Paid", "مدفوع")}</Badge>
        <Badge variant="secondary">{t("Draft", "مسودة")}</Badge>
        <Badge variant="destructive">{t("Overdue", "متأخر")}</Badge>
        <Badge variant="outline">{t("Outline", "محدّد")}</Badge>
        <Badge variant="ghost">{t("Ghost", "شفاف")}</Badge>
        <Badge variant="link">{t("Link", "رابط")}</Badge>
      </div>
    )
  },
}

export const Indicators: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex max-w-sm flex-col gap-4">
        <div className="flex items-center gap-2">
          <Spinner />
          <span className="text-sm">{t("Loading…", "جارٍ التحميل…")}</span>
          <KbdGroup>
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </div>
        <Separator />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    )
  },
}
