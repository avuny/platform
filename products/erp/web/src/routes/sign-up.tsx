import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SignUpForm } from "../features/auth-module/sign-up-form.js";

// Thin route (frontend-standards §3.1): the feature form owns the
// steps; success lands on the protected dashboard, which proves the
// session via /auth/me.
const SignUpPage = () => {
  const navigate = useNavigate();
  return (
    <section className="mx-auto w-full max-w-sm rounded-lg border border-border bg-card p-6 text-card-foreground">
      <SignUpForm
        onSignedUp={() => {
          void navigate({ to: "/dashboard" });
        }}
      />
    </section>
  );
};

export const Route = createFileRoute("/sign-up")({
  component: SignUpPage,
});
