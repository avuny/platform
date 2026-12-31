import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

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
// 9 OTP sends across both persisted specs vs the 20/hour IP cap):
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


// Holds the first routed request at the browser edge until
// release() is called, recording every arrival label in order.
// Used by the two-tab race below: a writer blocked on the native
// Web Lock never reaches the edge, so its label stays absent
// while the first writer is held.
function requestGate() {
  const arrivals: string[] = [];
  const presentedCookies: (string | undefined)[] = [];
  let releaseGate!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseGate = resolve;
  });
  let first = true;
  const handler = (label: string) => async (route: Route) => {
    arrivals.push(label);
    presentedCookies.push(
      /(?:^|;\s*)refresh_token=([^;]+)/.exec(
        route.request().headers().cookie ?? "",
      )?.[1],
    );
    if (first) {
      first = false;
      await gate;
    }
    await route.continue();
  };
  return { arrivals, presentedCookies, handler, release: () => releaseGate() };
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

// Two-tab native Web Locks race (gate 8248020617 finding 1, auth
// plan section 4.3): two pages in ONE browser context share the
// refresh cookie and the browser's native navigator.locks — no
// simulated lock manager. The first cookie-writing request is
// held at the browser edge (route handler, before it reaches the
// real API) while the second writer is triggered; if the native
// lock did not serialize, the second request would arrive at the
// edge during the hold and present the same cookie. Asserting it
// does not arrive, then releasing and checking both writers
// succeed against the real API with the same identity and a
// still-valid cookie chain (final reload), proves serialization
// plus no refresh-token reuse revocation. EN/light only: the lock
// is locale/theme-independent, and one extra OTP send keeps the
// spec inside the identifier/IP caps.
test("session persisted two-tab Web Locks race en light", async ({
  page,
}) => {
  test.skip(
    !persistedEnabled || !process.env.ERP_API_E2E_COMMAND,
    "persisted tier gated: needs TEST_DATABASE_URL (B2 venue) and ERP_API_E2E_COMMAND (B3 API entry)",
  );
  const t = copy.en;
  const email = `e2e-session-twotab-${Date.now()}@example.test`;

  // Sign-up seed via capture-sink OTP (tab A).
  const tabA = page;
  await seedShell(tabA, "en", "light");
  await tabA.goto("/sign-up");
  await tabA.getByLabel(t.email).fill(email);
  await tabA.getByRole("button", { name: t.sendCode }).click();
  const code = await waitForOtp(email);
  await tabA.getByLabel(t.code).first().fill(code);
  await tabA.getByRole("button", { name: t.verifyCode }).click();
  await tabA.getByLabel(t.password).fill(PASSWORD);
  await tabA.getByRole("button", { name: t.createAccount }).click();
  await expect(tabA).toHaveURL(/\/dashboard/);
  await expect(tabA.getByText(t.identityId)).toBeVisible();
  const identityId = await tabA.locator("dd").first().textContent();
  expect(identityId, "identity id rendered").toBeTruthy();

  // Tab B: same context, so same origin, same cookie jar, same
  // native lock manager.
  const tabB = await tabA.context().newPage();
  await seedShell(tabB, "en", "light");
  await tabB.goto("/dashboard");
  await expect(tabB.getByText(t.identityId)).toBeVisible();
  for (const tab of [tabA, tabB]) {
    const hasNativeLocks = await tab.evaluate(
      () => typeof navigator.locks?.request === "function",
    );
    expect(hasNativeLocks, "native navigator.locks present").toBe(true);
  }

  // Deterministic contention signal (advisory 8248669393 P1): a
  // narrow wrapper around the native navigator.locks.request in
  // each tab reports every lock request to the test, then
  // delegates unchanged to the captured native method — the real
  // browser lock manager still decides who waits. Without this,
  // "second request absent for 1s" could pass merely because the
  // second writer had not reached the lock yet.
  const lockRequests: string[] = [];
  for (const [tab, label] of [
    [tabA, "tab-a"],
    [tabB, "tab-b"],
  ] as const) {
    await tab.exposeFunction("__avunyLockSignal", (name: string) => {
      lockRequests.push(`${label}:${name}`);
    });
    await tab.addInitScript(() => {
      const locks = navigator.locks;
      const nativeRequest = locks.request.bind(locks) as (
        ...args: unknown[]
      ) => Promise<unknown>;
      Object.defineProperty(locks, "request", {
        configurable: true,
        value: (...args: unknown[]) => {
          // Looked up at call time: the exposed binding may be
          // installed after this init script runs.
          (
            window as unknown as {
              __avunyLockSignal?: (name: string) => void;
            }
          ).__avunyLockSignal?.(String(args[0]));
          return nativeRequest(...args);
        },
      });
    });
  }

  const refreshCookie = async () =>
    (await tabA.context().cookies()).find(
      (c) => c.name === "refresh_token",
    );

  // Phase 1: simultaneous reloads — both tabs bootstrap-refresh
  // against the same cookie at the same time.
  const cookieBeforeRace = await refreshCookie();
  expect(cookieBeforeRace?.httpOnly).toBe(true);
  const race = requestGate();
  const refreshStatuses: number[] = [];
  for (const [tab, label] of [
    [tabA, "tab-a"],
    [tabB, "tab-b"],
  ] as const) {
    await tab.route("**/api/auth/refresh", race.handler(label));
    tab.on("response", (response) => {
      if (new URL(response.url()).pathname === "/api/auth/refresh") {
        refreshStatuses.push(response.status());
      }
    });
  }
  lockRequests.length = 0;
  const reloadA = tabA.reload();
  const reloadB = tabB.reload();
  await expect
    .poll(() => race.arrivals.length, { timeout: 10_000 })
    .toBe(1);
  // Both tabs must have actually requested the native lock while
  // the first refresh is held at the edge — contention proven,
  // not inferred from a sleep.
  await expect
    .poll(() => [...lockRequests].sort(), { timeout: 10_000 })
    .toEqual([
      "tab-a:avuny-session-refresh",
      "tab-b:avuny-session-refresh",
    ]);
  // Second writer is queued on the native lock: its refresh must
  // not reach the network while the first is held. Short settle
  // only covers signal-to-network latency if the lock were broken.
  await tabA.waitForTimeout(500);
  expect(
    race.arrivals,
    "second refresh blocked on native Web Lock while first held",
  ).toHaveLength(1);
  race.release();
  await Promise.all([reloadA, reloadB]);
  await expect
    .poll(() => race.arrivals.length, { timeout: 10_000 })
    .toBe(2);
  for (const tab of [tabA, tabB]) {
    await expect(
      tab.getByRole("heading", { name: t.dashboard }),
    ).toBeVisible();
    await expect(tab.getByText(t.identityId)).toBeVisible();
    await expect(tab.locator("dd").first()).toHaveText(identityId!);
    await tab.unroute("**/api/auth/refresh");
  }
  expect(refreshStatuses.sort()).toEqual([200, 200]);
  // Per-request cookie proof: first refresh presented the
  // pre-race cookie, second presented the rotated one — never
  // the retired token twice.
  expect(race.presentedCookies[0]).toBe(cookieBeforeRace?.value);
  expect(race.presentedCookies[1]).toBeTruthy();
  expect(race.presentedCookies[1]).not.toBe(cookieBeforeRace?.value);
  const cookieAfterRace = await refreshCookie();
  expect(cookieAfterRace?.httpOnly).toBe(true);
  expect(
    cookieAfterRace?.value,
    "refresh cookie rotated during the race",
  ).not.toBe(cookieBeforeRace?.value);

  // Phase 2: refresh (tab A reload) vs sign-in (tab B) — sign-in
  // writes the same cookie and must queue behind the held
  // refresh instead of racing it.
  await tabB.goto("/sign-in");
  await tabB.getByLabel(t.email).fill(email);
  await tabB.getByLabel(t.password).fill(PASSWORD);
  const signInRace = requestGate();
  await tabA.route("**/api/auth/refresh", signInRace.handler("refresh"));
  await tabB.route("**/api/auth/sign-in", signInRace.handler("sign-in"));
  lockRequests.length = 0;
  const reloadA2 = tabA.reload();
  await expect
    .poll(() => signInRace.arrivals, { timeout: 10_000 })
    .toEqual(["refresh"]);
  await tabB.getByRole("button", { name: t.signIn }).click();
  // Sign-in must have actually requested the native lock while
  // the refresh is held — queued contention, not a sleep.
  await expect
    .poll(() => [...lockRequests].sort(), { timeout: 10_000 })
    .toEqual([
      "tab-a:avuny-session-refresh",
      "tab-b:avuny-session-refresh",
    ]);
  await tabA.waitForTimeout(500);
  expect(
    signInRace.arrivals,
    "sign-in blocked on native Web Lock while refresh held",
  ).toEqual(["refresh"]);
  signInRace.release();
  await reloadA2;
  await expect(tabB).toHaveURL(/\/dashboard/);
  await expect(tabB.getByText(t.identityId)).toBeVisible();
  await expect(tabB.locator("dd").first()).toHaveText(identityId!);
  await expect(
    tabA.getByRole("heading", { name: t.dashboard }),
  ).toBeVisible();
  expect(signInRace.arrivals).toEqual(["refresh", "sign-in"]);
  await tabA.unroute("**/api/auth/refresh");
  await tabB.unroute("**/api/auth/sign-in");

  // Final reload: the cookie chain left by both races is still
  // valid — no reuse revocation, no unexpected sign-out.
  await tabA.reload();
  await expect(
    tabA.getByRole("heading", { name: t.dashboard }),
  ).toBeVisible();
  await expect(tabA.locator("dd").first()).toHaveText(identityId!);
  await expect(tabA).toHaveURL(/\/dashboard/);
});
