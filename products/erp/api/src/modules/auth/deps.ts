import type {
  AuthService,
  IdentifierService,
  IssuanceService,
  OtpService,
  ResetService,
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
  /**
   * S3 account management (issue #12). Present only when the root could build
   * them, which needs the OTP proof keys: a reset is authorised by a
   * forgotten-password proof, so a host without a proof secret has nothing to
   * verify and mounts no reset route.
   */
  reset?: ResetService;
  identifiers?: IdentifierService;
  /** #383: proof issuance for the two account endpoints. */
  issuance?: IssuanceService;
}
