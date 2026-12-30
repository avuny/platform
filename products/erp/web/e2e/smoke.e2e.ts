import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  captureFileName,
  captureMatrix,
  type CaptureLocale,
  type CaptureMatrixEntry,
  type CaptureTheme,
} from "@avuny/test-support";

// Smoke + axe + captures for the existing erp/web routes (issue
// #115). In-memory labelled: every /api/** request is intercepted
// and aborted in the browser, so this suite proves the shell
// routes, EN/AR RTL, dark/light theme roles, and accessibility of
// the rendered screens only. It makes no persisted-OTP, session,
// database, or version-bump claim; that proof stays with #83 and
// the #84 rig slices.
//
// Matrix: the shared EN/AR x dark/light capture matrix from
// @avuny/test-support (#84), seeded through the same
// localStorage keys the pre-paint script in index.html reads
// (erp-web:language / erp-web:theme), asserting lang/dir/data-theme
// on <html> before the heading, axe, and capture assertions.
// Captures land in ../captures/ with the existing naming
// (<route>-<locale>-<theme>.png) and are inspected by the author,
// Arabic frames included; no pixel-diff (test-support tier
// contract).

const matrix = captureMatrix();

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

async function seedShell(page: Page, locale: CaptureLocale, theme: CaptureTheme) {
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

async function expectShell(page: Page, entry: CaptureMatrixEntry) {
  const { locale, theme } = entry;
  const html = page.locator("html");
  await expect(html).toHaveAttribute("lang", locale);
  await expect(html).toHaveAttribute("dir", entry.dir);
  await expect(html).toHaveAttribute("data-theme", theme);
}

for (const route of routes) {
  for (const entry of matrix) {
    const { locale, theme } = entry;
    test(`${route.name} ${entry.label}: heading, axe, capture`, async ({
      page,
    }) => {
      await seedShell(page, locale, theme);
      await page.goto(route.path);
      await expectShell(page, entry);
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
        path: `captures/${captureFileName(route.name, entry)}`,
        fullPage: true,
      });
    });
  }
}

for (const entry of matrix) {
  test(`dashboard guard ${entry.label}: redirects to sign-in`, async ({
    page,
  }) => {
    await seedShell(page, entry.locale, entry.theme);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in(\?|$)/);
    await expect(page).toHaveURL(/returnTo=/);
    await expectShell(page, entry);
  });
}

// Org shell/dashboard captures (#324): the authenticated layout
// (org sidebar from the web-ui block) only renders behind the
// session guard, and the access token is memory-only, so the
// capture drives the real sign-in form against intercepted
// /api/auth/sign-in + /api/auth/me responses. In-memory labelled:
// no request leaves for a real API and no persisted-session claim
// is made; session proof stays with #83.
const dashboardCopy = {
  en: {
    email: "Email",
    password: "Password",
    submit: "Sign in",
    heading: "Dashboard",
    nav: "Main navigation",
  },
  ar: {
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    submit: "تسجيل الدخول",
    heading: "لوحة التحكم",
    nav: "التنقل الرئيسي",
  },
} as const;

for (const entry of matrix) {
  const { locale, theme } = entry;
  test(`dashboard org shell ${entry.label}: heading, axe, capture`, async ({
    page,
  }) => {
    await page.addInitScript(
      ([language, mode]) => {
        localStorage.setItem("erp-web:language", language);
        localStorage.setItem("erp-web:theme", mode);
      },
      [locale, theme] as const,
    );
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/auth/sign-in") {
        await route.fulfill({
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: { accessToken: "capture-only-token" },
          }),
        });
        return;
      }
      if (url.pathname === "/api/auth/me") {
        await route.fulfill({
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: {
              identityId: "capture-identity",
              sessionId: "capture-session",
            },
          }),
        });
        return;
      }
      await route.abort();
    });

    const copy = dashboardCopy[locale];
    await page.goto("/sign-in?returnTo=%2Fdashboard");
    await expectShell(page, entry);
    await page.getByLabel(copy.email).fill("capture@example.com");
    await page.getByLabel(copy.password).fill("capture-password-1");
    await page.getByRole("button", { name: copy.submit }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expectShell(page, entry);
    await expect(
      page.getByRole("heading", { name: copy.heading }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: copy.nav }),
    ).toBeVisible();
    await expect(page.getByText("capture-identity")).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(
      axe.violations,
      `axe violations on /dashboard (${locale}/${theme}): ${JSON.stringify(
        axe.violations.map((violation) => violation.id),
      )}`,
    ).toEqual([]);

    await page.screenshot({
      path: `captures/${captureFileName("dashboard", entry)}`,
      fullPage: true,
    });
  });
}
