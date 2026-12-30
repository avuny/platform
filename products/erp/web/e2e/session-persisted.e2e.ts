import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { persistedEnabled } from "./support/env.js";
import { waitForOtp } from "./support/outbox.js";

// Persisted session proof (lane #50, issue #83 venue): real
// erp/api (e2e-server entry) + database + capture-sink OTP through
// the web /api proxy, no interception except the one corrupt-token
// leg below. Gated exactly like sign-up-persisted.e2e.ts: runs
// only when TEST_DATABASE_URL is set and playwright.config.ts
// starts the API webServer (ERP_API_E2E_COMMAND); otherwise every
// cell skips with that named reason and no persisted claim is
// made.
//
// Per EN/AR x dark/light cell, unique email (identifier/IP caps:
// 8 OTP sends across both persisted specs vs the 20/hour IP cap):
// 1. sign-up seed via OTP -> dashboard;
// 2. fresh browser context (no cookie, no memory token — there is
//    no sign-out UI yet, named limit): invalid credentials show
//    the translated form error, stay on /sign-in, password field
//    cleared (resetOnCode);
// 3. sign-in -> dashboard with live /auth/me identity, refresh
//    cookie httpOnly;
// 4. reload: memory token gone, session hydrates from the cookie
//    (exactly one refresh, then /auth/me 200) and stays on
//    /dashboard;
// 5. corrupt-token leg: the access token is memory-only
//    (session.ts), so expiry is simulated by rewriting the first
//    /auth/me Authorization header to a bogus token at the browser
//    edge — the request still reaches the real API, which answers
//    the canonical UNAUTHENTICATED 401. The mutator must refresh
//    via the cookie and replay exactly once: observed sequence
//    refresh(200) [bootstrap] -> me(401) -> refresh(200) ->
//    me(200), still on /dashboard with identity rendered.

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
    signIn: "Sign in",
    invalidCredentials: "Email or password is incorrect.",
    dashboard: "Dashboard",
    identityId: "Identity ID",
  },
  ar: {
    email: "البريد الإلكتروني",
    sendCode: "إرسال الرمز",
    code: "رمز لمرة واحدة",
    verifyCode: "التحقق من الرمز",
    password: "كلمة المرور",
    createAccount: "إنشاء الحساب",
    signIn: "تسجيل الدخول",
    invalidCredentials: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    dashboard: "لوحة التحكم",
    identityId: "معرّف الهوية",
  },
} as const;

const PASSWORD = "correct-horse-battery-staple-83";

async function seedShell(page: Page, locale: Locale, theme: Theme) {
  await page.addInitScript(
    ([language, mode]) => {
      localStorage.setItem("erp-web:language", language);
      localStorage.setItem("erp-web:theme", mode);
    },
    [locale, theme] as const,
  );
}

type ObservedCall = readonly [kind: "me" | "refresh", status: number];

for (const locale of ["en", "ar"] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`session persisted ${locale} ${theme}`, async ({
      page,
      browser,
    }) => {
      test.skip(
        !persistedEnabled || !process.env.ERP_API_E2E_COMMAND,
        "persisted tier gated: needs TEST_DATABASE_URL (B2 venue) and ERP_API_E2E_COMMAND (B3 API entry)",
      );
      const t = copy[locale];
      const email = `e2e-session-${locale}-${theme}-${Date.now()}@example.test`;

      // 1. Sign-up seed via capture-sink OTP.
      await seedShell(page, locale, theme);
      await page.goto("/sign-up");
      await page.getByLabel(t.email).fill(email);
      await page.getByRole("button", { name: t.sendCode }).click();
      const code = await waitForOtp(email);
      await page.getByLabel(t.code).first().fill(code);
      await page.getByRole("button", { name: t.verifyCode }).click();
      await page.getByLabel(t.password).fill(PASSWORD);
      await page.getByRole("button", { name: t.createAccount }).click();
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(
        page.getByRole("heading", { name: t.dashboard }),
      ).toBeVisible();

      // 2-5. Fresh context: no refresh cookie, no memory token.
      const baseURL = test.info().project.use.baseURL as string;
      const freshContext = await browser.newContext({ baseURL });
      try {
        const fresh = await freshContext.newPage();
        await seedShell(fresh, locale, theme);

        const observed: ObservedCall[] = [];
        fresh.on("response", (response) => {
          const path = new URL(response.url()).pathname;
          if (path === "/api/auth/me") {
            observed.push(["me", response.status()]);
          } else if (path === "/api/auth/refresh") {
            observed.push(["refresh", response.status()]);
          }
        });

        // 2. Invalid credentials: translated error, no navigation,
        // password cleared for the retry.
        await fresh.goto("/sign-in");
        await fresh.getByLabel(t.email).fill(email);
        await fresh.getByLabel(t.password).fill("wrong-password-83");
        await fresh.getByRole("button", { name: t.signIn }).click();
        await expect(fresh.getByText(t.invalidCredentials)).toBeVisible();
        await expect(fresh).toHaveURL(/\/sign-in/);
        await expect(fresh.getByLabel(t.password)).toHaveValue("");

        // 3. Sign-in: session established, identity from /auth/me.
        await fresh.getByLabel(t.password).fill(PASSWORD);
        await fresh.getByRole("button", { name: t.signIn }).click();
        await expect(fresh).toHaveURL(/\/dashboard/);
        await expect(
          fresh.getByRole("heading", { name: t.dashboard }),
        ).toBeVisible();
        await expect(fresh.getByText(t.identityId)).toBeVisible();

        const cookies = await freshContext.cookies();
        const refresh = cookies.find((c) => c.name === "refresh_token");
        expect(refresh, "refresh cookie present").toBeTruthy();
        expect(refresh?.httpOnly, "refresh cookie httpOnly").toBe(true);

        // 4. Reload hydration: one cookie refresh, then me 200.
        let marker = observed.length;
        await fresh.reload();
        await expect(
          fresh.getByRole("heading", { name: t.dashboard }),
        ).toBeVisible();
        await expect(fresh.getByText(t.identityId)).toBeVisible();
        await expect(fresh).toHaveURL(/\/dashboard/);
        expect(observed.slice(marker)).toEqual([
          ["refresh", 200],
          ["me", 200],
        ]);

        // 5. Corrupt access token on the first /auth/me after a
        // reload: real API 401 -> cookie refresh -> exactly one
        // replay -> still on dashboard.
        let corrupted = false;
        await fresh.route("**/api/auth/me", async (route) => {
          if (corrupted) {
            await route.continue();
            return;
          }
          corrupted = true;
          await route.continue({
            headers: {
              ...route.request().headers(),
              authorization: "Bearer e2e-corrupt-access-token",
            },
          });
        });
        marker = observed.length;
        await fresh.reload();
        await expect(
          fresh.getByRole("heading", { name: t.dashboard }),
        ).toBeVisible();
        await expect(fresh.getByText(t.identityId)).toBeVisible();
        await expect(fresh).toHaveURL(/\/dashboard/);
        expect(corrupted, "corrupt-token leg actually ran").toBe(true);
        expect(observed.slice(marker)).toEqual([
          ["refresh", 200],
          ["me", 401],
          ["refresh", 200],
          ["me", 200],
        ]);
        await fresh.unroute("**/api/auth/me");

        const axe = await new AxeBuilder({ page: fresh }).analyze();
        expect(axe.violations.map((v) => v.id)).toEqual([]);
        await fresh.screenshot({
          path: `captures/session-persisted-${locale}-${theme}.png`,
          fullPage: true,
        });
      } finally {
        await freshContext.close();
      }
    });
  }
}
