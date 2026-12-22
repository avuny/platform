import type { Meta, StoryObj } from "@storybook/react-vite"
import { Alert, AlertDescription, AlertTitle } from "../components/alert"
import { Avatar, AvatarFallback } from "../components/avatar"
import { Button } from "../components/button"
import { Calendar } from "../components/calendar"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../components/card"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/tabs"
import { Toaster, toast } from "../components/sonner"
import { useBoardCopy } from "../../.storybook/locale"

const meta: Meta = { title: "Primitives/Feedback and data" }
export default meta
type Story = StoryObj

export const AlertsAndCard: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex max-w-md flex-col gap-4">
        <Alert>
          <AlertTitle>{t("Stock low", "المخزون منخفض")}</AlertTitle>
          <AlertDescription>
            {t("3 items below reorder point.", "٣ أصناف دون حد إعادة الطلب.")}
          </AlertDescription>
        </Alert>
        <Alert variant="destructive">
          <AlertTitle>{t("Payment failed", "فشل الدفع")}</AlertTitle>
          <AlertDescription>
            {t("The bank declined the card.", "رفض البنك البطاقة.")}
          </AlertDescription>
        </Alert>
        <Card>
          <CardHeader>
            <CardTitle>{t("Invoice INV-1042", "فاتورة INV-1042")}</CardTitle>
            <CardDescription>
              {t("Due in 7 days", "تستحق خلال ٧ أيام")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center gap-3">
            <Avatar>
              <AvatarFallback>AT</AvatarFallback>
            </Avatar>
            <span className="tabular-nums">EGP 12,500.00</span>
          </CardContent>
          <CardFooter>
            <Button size="sm">{t("Record payment", "تسجيل دفعة")}</Button>
          </CardFooter>
        </Card>
      </div>
    )
  },
}

export const TableAndTabs: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <Tabs defaultValue="invoices" className="max-w-xl">
        <TabsList>
          <TabsTrigger value="invoices">{t("Invoices", "الفواتير")}</TabsTrigger>
          <TabsTrigger value="payments">{t("Payments", "المدفوعات")}</TabsTrigger>
        </TabsList>
        <TabsContent value="invoices">
          <Table>
            <TableCaption>{t("Recent invoices", "أحدث الفواتير")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Number", "الرقم")}</TableHead>
                <TableHead>{t("Customer", "العميل")}</TableHead>
                <TableHead className="text-end">{t("Total", "الإجمالي")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>INV-1042</TableCell>
                <TableCell>{t("Acme Trading", "شركة الأفق")}</TableCell>
                <TableCell className="text-end tabular-nums">12,500.00</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>INV-1041</TableCell>
                <TableCell>{t("Nile Foods", "أغذية النيل")}</TableCell>
                <TableCell className="text-end tabular-nums">3,275.50</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TabsContent>
        <TabsContent value="payments">
          <p className="text-sm text-muted-foreground">
            {t("No payments yet.", "لا توجد مدفوعات بعد.")}
          </p>
        </TabsContent>
      </Tabs>
    )
  },
}

export const CalendarAndToast: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex flex-col items-start gap-4">
        <Calendar mode="single" selected={new Date(2026, 11, 22)} />
        <Button
          variant="outline"
          onClick={() => toast.success(t("Saved", "تم الحفظ"))}
        >
          {t("Show toast", "إظهار إشعار")}
        </Button>
        <Toaster />
      </div>
    )
  },
}
