import { z } from "@avuny/zod";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { SignInForm } from "../features/auth-module/sign-in-form.js";
import { resolveReturnTo } from "../lib/guard.js";

// Thin route: validateSearch owns the return-to URL
// (frontend-standards §3.1/3.2), the feature form owns the fields.
const searchSchema = z.object({
  returnTo: z.string().optional(),
});

const SignInPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { returnTo } = Route.useSearch();

  return (
    <section className="mx-auto grid w-full max-w-sm gap-4 rounded-lg border border-border bg-card p-6 text-card-foreground">
      <div className="grid gap-1">
        <h1 className="text-xl font-semibold">{t("auth.signInTitle")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("auth.signInBody")}
        </p>
      </div>
      <SignInForm
        onSignedIn={() => {
          void navigate({ to: resolveReturnTo(returnTo) });
        }}
      />
    </section>
  );
};

export const Route = createFileRoute("/sign-in")({
  validateSearch: searchSchema,
  component: SignInPage,
});
