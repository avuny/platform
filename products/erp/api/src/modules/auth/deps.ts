import type {
  AuthService,
  OtpService,
  SignUpService,
} from "@avuny/auth";
import type {
  AuthRoutesOptions,
  OtpRoutesOptions,
} from "@avuny/auth/hono";

/**
 * Auth module deps (issue #174, books module shape cleaned):
 * types + explicit wiring only — no singletons, no Proxy globals.
 * The composition root (`src/app.ts`) constructs every service and
 * passes them in; this module only mounts routes.
 */
export interface AuthModuleDeps {
  auth: AuthService;
  routeOptions: Omit<AuthRoutesOptions, "translateError">;
  /** Present only when OTP/sign-up deps were mounted by the root. */
  otp?: OtpService;
  signUp?: SignUpService;
  otpRouteOptions?: Pick<
    OtpRoutesOptions,
    "delivery" | "scheduleAfterResponse"
  >;
}
