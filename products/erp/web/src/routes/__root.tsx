import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { Languages, Moon, Sun, SunMoon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Toaster } from "sonner";
import { nextThemeMode } from "../lib/theme.js";
import { useLanguage, useTheme } from "../providers/index.js";

// Shell chrome: hairline header, logical properties only so RTL
// mirrors without physical overrides. Root error boundary +
// translated 404 (frontend-standards §3.6; books has neither).
const RootLayout = () => {
  const { t } = useTranslation();
  const { locale, setLocale } = useLanguage();
  const { mode, setMode } = useTheme();
  const ThemeIcon = mode === "dark" ? Moon : mode === "light" ? Sun : SunMoon;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        {t("shell.skipToContent")}
      </a>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <span className="font-semibold ltr:tracking-tight">
            {t("shell.appName")}
          </span>
          <nav className="flex items-center gap-3 text-sm">
            <Link to="/" className="text-muted-foreground hover:text-foreground">
              {t("shell.home")}
            </Link>
            <Link
              to="/dashboard"
              className="text-muted-foreground hover:text-foreground"
            >
              {t("shell.dashboard")}
            </Link>
            <Link
              to="/sign-in"
              className="text-muted-foreground hover:text-foreground"
            >
              {t("shell.signIn")}
            </Link>
            <Link
              to="/sign-up"
              className="text-muted-foreground hover:text-foreground"
            >
              {t("shell.signUp")}
            </Link>
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <button
              type="button"
              aria-label={t("shell.language")}
              onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-sm"
            >
              <Languages aria-hidden className="size-4" />
              {locale === "ar" ? "EN" : "عربي"}
            </button>
            <button
              type="button"
              aria-label={`${t("shell.theme")}: ${t(
                mode === "dark"
                  ? "shell.themeDark"
                  : mode === "light"
                    ? "shell.themeLight"
                    : "shell.themeSystem",
              )}`}
              onClick={() => setMode(nextThemeMode(mode))}
              className="inline-flex items-center rounded-md border border-border px-2.5 py-1.5 text-sm"
            >
              <ThemeIcon aria-hidden className="size-4" />
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
      <Toaster richColors position="bottom-center" />
    </div>
  );
};

const NotFound = () => {
  const { t } = useTranslation();
  return (
    <section className="grid gap-2">
      <h1 className="text-xl font-semibold">{t("shell.notFoundTitle")}</h1>
      <p className="text-muted-foreground">{t("shell.notFoundBody")}</p>
      <Link to="/" className="text-primary underline">
        {t("shell.backHome")}
      </Link>
    </section>
  );
};

const RootError = ({ reset }: { reset: () => void }) => {
  const { t } = useTranslation();
  return (
    <section className="grid gap-2 p-8">
      <h1 className="text-xl font-semibold">{t("shell.errorTitle")}</h1>
      <p className="text-muted-foreground">{t("shell.errorBody")}</p>
      <button
        type="button"
        onClick={reset}
        className="w-fit rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground"
      >
        {t("shell.retry")}
      </button>
    </section>
  );
};

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
  errorComponent: RootError,
});
