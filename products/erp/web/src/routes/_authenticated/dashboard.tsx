import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

const DashboardPage = () => {
  const { t } = useTranslation();
  return (
    <section className="grid gap-2">
      <h1 className="text-xl font-semibold">{t("shell.protectedTitle")}</h1>
      <p className="text-muted-foreground">{t("shell.protectedBody")}</p>
    </section>
  );
};

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardPage,
});
