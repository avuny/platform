import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Smoke + axe + captures for the existing erp/web routes (issue
// #115). In-memory labelled: every /api/** request is intercepted
// and aborted in the browser, so this suite proves the shell
// routes, EN/AR RTL, dark/light theme roles, and accessibility of
// the rendered screens only. It makes no persisted-OTP, session,
// database, or version-bump claim; that proof stays with #83 and
// the #84 rig slices.
//
// Matrix: EN/AR x dark/light per route, seeded through the same
// localStorage keys the pre-paint script in index.html reads
// (erp-web:language / erp-web:theme), asserting lang/dir/data-theme
// on <html> before the heading, axe, and capture assertions.
// Captures land in ../captures/ with the existing naming
// (<route>-<locale>-<theme>.png) and are inspected by the author,
// Arabic frames included; no pixel-diff (test-support tier
// contract).

type Locale = "en" | "ar";
type Theme = "light" | "dark";

const locales: Locale[] = ["en", "ar"];
const themes: Theme[] = ["light", "dark"];

const routes = [
  {
    name: "home",
    path: "/",
    heading: { en: "ERP workspace", ar: "مساحة عمل ERP" },
  },
  {
    name: "sign-in",
    path: "/sign-in",
    heading: { en: "Sign in", ar: "تسجيل الدخول" },
  },
  {
    name: "sign-up",
    path: "/sign-up",
    heading: { en: "Create your account", ar: "إنشاء حسابك" },
  },
  {
    name: "not-found",
    path: "/no-such-route",
    heading: { en: "Page not found", ar: "الصفحة غير موجودة" },
  },
] as const;

async function seedShell(page: Page, locale: Locale, theme: Theme) {
  await page.addInitScript(
    ([language, mode]) => {
      localStorage.setItem("erp-web:language", language);
      localStorage.setItem("erp-web:theme", mode);
    },
    [locale, theme] as const,
  );
  // In-memory label, enforced: no request leaves for a real API.
  await page.route("**/api/**", (route) => route.abort());
}

async function expectShell(page: Page, locale: Locale, theme: Theme) {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("lang", locale);
  await expect(html).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
  await expect(html).toHaveAttribute("data-theme", theme);
}

for (const route of routes) {
  for (const locale of locales) {
    for (const theme of themes) {
      test(`${route.name} ${locale} ${theme}: heading, axe, capture`, async ({
        page,
      }) => {
        await seedShell(page, locale, theme);
        await page.goto(route.path);
        await expectShell(page, locale, theme);
        await expect(
          page.getByRole("heading", { name: route.heading[locale] }),
        ).toBeVisible();

        const axe = await new AxeBuilder({ page }).analyze();
        expect(
          axe.violations,
          `axe violations on ${route.path} (${locale}/${theme}): ${JSON.stringify(
            axe.violations.map((violation) => violation.id),
          )}`,
        ).toEqual([]);

        await page.screenshot({
          path: `captures/${route.name}-${locale}-${theme}.png`,
          fullPage: true,
        });
      });
    }
  }
}

for (const locale of locales) {
  for (const theme of themes) {
    test(`dashboard guard ${locale} ${theme}: redirects to sign-in`, async ({
      page,
    }) => {
      await seedShell(page, locale, theme);
      await page.goto("/dashboard");
      await expect(page).toHaveURL(/\/sign-in(\?|$)/);
      await expect(page).toHaveURL(/returnTo=/);
      await expectShell(page, locale, theme);
    });
  }
}
