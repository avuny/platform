import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

// Thin route: glue only, features decide nothing about navigation.
const HomePage = () => {
  const { t } = useTranslation();
  return (
    <section className="grid max-w-2xl gap-3">
      <h1 className="text-2xl font-semibold ltr:tracking-tight">
        {t("shell.welcomeTitle")}
      </h1>
      <p className="text-muted-foreground">{t("shell.welcomeBody")}</p>
      <Link
        to="/sign-in"
        className="w-fit rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground"
      >
        {t("shell.signIn")}
      </Link>
    </section>
  );
};

export const Route = createFileRoute("/")({ component: HomePage });
