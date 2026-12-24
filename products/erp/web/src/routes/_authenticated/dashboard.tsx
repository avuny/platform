import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useCurrentIdentity } from "../../features/auth-module/auth-api.js";

// Signed-in landing: session proof is the live /auth/me identity
// (issue #83 criterion 4), never a locally invented "signed in"
// state. If /auth/me fails, the translated error is shown plainly.
const DashboardPage = () => {
  const { t } = useTranslation();
  const { identity, isPending, isError, errorKey } = useCurrentIdentity();

  return (
    <section className="grid max-w-2xl gap-3">
      <h1 className="text-xl font-semibold">{t("shell.protectedTitle")}</h1>
      <p className="text-muted-foreground">{t("shell.protectedBody")}</p>
      {isPending ? (
        <p className="text-sm text-muted-foreground">
          {t("auth.loadingIdentity")}
        </p>
      ) : null}
      {isError ? (
        <p
          role="alert"
          className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          {t(errorKey ?? "auth.sessionExpired")}
        </p>
      ) : null}
      {identity ? (
        <dl className="grid gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground">
          <div className="grid gap-0.5">
            <dt className="text-sm font-medium">{t("auth.identityId")}</dt>
            <dd dir="ltr" className="break-all text-sm text-muted-foreground">
              {identity.identityId}
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-sm font-medium">{t("auth.sessionId")}</dt>
            <dd dir="ltr" className="break-all text-sm text-muted-foreground">
              {identity.sessionId}
            </dd>
          </div>
        </dl>
      ) : null}
    </section>
  );
};

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardPage,
});
