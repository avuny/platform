import { z } from "@avuny/zod";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SignInForm } from "../features/auth-module/sign-in-form.js";
import { resolveReturnTo } from "../lib/guard.js";

// Thin route: validateSearch owns the return-to URL
// (frontend-standards §3.1/3.2), the feature form owns the fields
// and copy (FormShell block); no translation in the route.
const searchSchema = z.object({
  returnTo: z.string().optional(),
});

const SignInPage = () => {
  const navigate = useNavigate();
  const { returnTo } = Route.useSearch();

  return (
    <section className="mx-auto w-full max-w-sm rounded-lg border border-border bg-card p-6 text-card-foreground">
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
