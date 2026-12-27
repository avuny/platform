import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { persistedEnabled } from "./support/env.js";
import { waitForOtp } from "./support/outbox.js";

// Persisted sign-up proof (issue #83): real erp/api + database +
// capture-sink OTP, no /api/** interception. Gated: runs only when
// TEST_DATABASE_URL is set and playwright.config.ts starts the API
// webServer (ERP_API_E2E_COMMAND, B3 entry); otherwise every cell
// skips with that named reason and no persisted claim is made.
// EN/AR x dark/light, unique email per cell (identifier/IP caps),
// wrong code and weak password show translated errors, correct
// flow lands on /dashboard with the refresh cookie httpOnly.

type Locale = "en" | "ar";
type Theme = "light" | "dark";

const copy = {
  en: {
    email: "Email",
    sendCode: "Send code",
    code: "One-time code",
    verifyCode: "Verify code",
    password: "Password",
    createAccount: "Create account",
    dashboard: "Dashboard",
  },
  ar: {
    email: "البريد الإلكتروني",
    sendCode: "إرسال الرمز",
    code: "رمز لمرة واحدة",
    verifyCode: "التحقق من الرمز",
    password: "كلمة المرور",
    createAccount: "إنشاء الحساب",
    dashboard: "لوحة التحكم",
  },
} as const;

async function seedShell(page: Page, locale: Locale, theme: Theme) {
  await page.addInitScript(
    ([language, mode]) => {
      localStorage.setItem("erp-web:language", language);
      localStorage.setItem("erp-web:theme", mode);
    },
    [locale, theme] as const,
  );
}

for (const locale of ["en", "ar"] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`sign-up persisted ${locale} ${theme}`, async ({ page, context }) => {
      test.skip(
        !persistedEnabled || !process.env.ERP_API_E2E_COMMAND,
        "persisted tier gated: needs TEST_DATABASE_URL (B2 venue) and ERP_API_E2E_COMMAND (B3 API entry)",
      );
      const t = copy[locale];
      const email = `e2e-${locale}-${theme}-${Date.now()}@example.test`;
      await seedShell(page, locale, theme);
      await page.goto("/sign-up");
      await page.getByLabel(t.email).fill(email);
      await page.getByRole("button", { name: t.sendCode }).click();

      const code = await waitForOtp(email);
      const wrong = code === "000000" ? "111111" : "000000";
      await page.getByLabel(t.code).first().fill(wrong);
      await page.getByRole("button", { name: t.verifyCode }).click();
      await expect(page.getByRole("alert")).toBeVisible();

      await page.getByLabel(t.code).first().fill(code);
      await page.getByRole("button", { name: t.verifyCode }).click();

      await page.getByLabel(t.password).fill("short");
      await page.getByRole("button", { name: t.createAccount }).click();
      await expect(page.getByText(/characters|أحرف/)).toBeVisible();

      await page
        .getByLabel(t.password)
        .fill("correct-horse-battery-staple-83");
      await page.getByRole("button", { name: t.createAccount }).click();
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(
        page.getByRole("heading", { name: t.dashboard }),
      ).toBeVisible();

      const cookies = await context.cookies();
      const refresh = cookies.find((c) => c.name === "refresh_token");
      expect(refresh, "refresh cookie present").toBeTruthy();
      expect(refresh?.httpOnly, "refresh cookie httpOnly").toBe(true);

      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      await page.screenshot({
        path: `captures/sign-up-persisted-${locale}-${theme}.png`,
        fullPage: true,
      });
    });
  }
}
