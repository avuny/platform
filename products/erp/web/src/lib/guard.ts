// Route guard decision (frontend-standards §3.2): beforeLoad guards
// with a return-to URL, component guard only as render fallback.
// Pure so the return-to rules are unit-tested without a router.
export type GuardDecision =
  | { allow: true }
  | { allow: false; redirectTo: "/sign-in"; returnTo: string };

const safeReturnTo = (value: string | undefined): string =>
  value && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/dashboard";

export const resolveGuard = (
  hasSession: boolean,
  attemptedPath: string,
): GuardDecision =>
  hasSession
    ? { allow: true }
    : {
        allow: false,
        redirectTo: "/sign-in",
        returnTo: safeReturnTo(attemptedPath),
      };

export const resolveReturnTo = safeReturnTo;
