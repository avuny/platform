import { z } from "@avuny/zod";
import {
  AuthErrorCode,
  authErrorHttpStatus,
  authErrorMessageKey,
} from "./errors.js";

export { AuthErrorCode, authErrorHttpStatus, authErrorMessageKey };

// Client-safe contracts. Identifier is a plain string: infrastructure
// accepts email/phone/username (D-AUTH-06); the current UI restricts
// to email, the API does not.
// Books SignInBodySchema shape: identifier + password only.
// Platform comes from the x-client-platform header (books
// getClientPlatform), never from the body a client can spoof.
export const signInRequestSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

// Books RefreshBodySchema: body optional (web sends cookie only).
export const refreshRequestSchema = z
  .object({
    refreshToken: z.string().min(1).optional(),
  })
  .optional()
  .default({});

export const sessionTokensSchema = z.object({
  identityId: z.string(),
  sessionId: z.string(),
  accessToken: z.string(),
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string().optional(),
});

// Wire error: stable code + stable i18n message key; `msg` is filled
// by the product api intl layer in the request locale. Contracts
// never own translations (Khaled 2026-12-22): @avuny/i18n owns
// locale resolution, product intl catalogues own en/ar messages.
export const authErrorSchema = z.object({
  error: z.enum(Object.values(AuthErrorCode) as [string, ...string[]]),
  messageKey: z.string(),
  msg: z.string(),
});

// Books apiValidationErrorSchema shape (packages/contracts/src/
// errors): the OpenAPI validation hook answers 422 with this.
export const apiValidationErrorSchema = z.object({
  success: z.literal(false),
  type: z.literal("validation"),
  code: z.literal("VALIDATION_ERROR"),
  message: z.string(),
  errors: z.array(
    z.object({
      path: z.array(z.union([z.string(), z.number()])),
      code: z.string(),
      message: z.string(),
    }),
  ),
});

// S2 surface (plan 4.4). These describe the API a client sees and hold
// under any ruling on the four open S2 divergences: nothing here decides
// where the destination is stored, how send limits are counted, or when
// delivery happens.
export const sendOtpRequestSchema = z.object({
  identifier: z.string().min(1),
});
export type SendOtpRequest = z.infer<typeof sendOtpRequestSchema>;

// Books SendOtpResponseSchema: the code never appears in a response.
export const sendOtpResponseSchema = z.object({
  challengeId: z.string().min(1),
  expiresAt: z.string(),
  resendAvailableAt: z.string(),
});
export type SendOtpResponse = z.infer<typeof sendOtpResponseSchema>;

export const verifyOtpRequestSchema = z.object({
  challengeId: z.string().min(1),
  code: z.string().min(1),
});
export type VerifyOtpRequest = z.infer<typeof verifyOtpRequestSchema>;

export const verifyOtpResponseSchema = z.object({
  verificationToken: z.string().min(1),
  expiresAt: z.string(),
});
export type VerifyOtpResponse = z.infer<typeof verifyOtpResponseSchema>;

// #383: proof issuance for the account endpoints. The forgot-password send
// takes the identifier the person typed and answers exactly what the sign-up
// send answers - the challenge and never the code - so a caller cannot tell a
// registered address from an unregistered one by the response.
export const forgotPasswordRequestSchema = z.object({
  identifier: z.string().min(1),
});
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

// The re-auth send is authenticated, and the identity and session come from
// the bearer, never from this body. `identifier` names which of the caller's
// own verified identifiers the code goes to; it is required, because naming it
// is also what proves the caller knows which address they are re-authenticating
// from, and an identifier that is not theirs, or is unverified, is refused.
export const reAuthRequestSchema = z.object({
  identifier: z.string().min(1),
});
export type ReAuthRequest = z.infer<typeof reAuthRequestSchema>;

// Sign-up redeems a proof and submits the identifier the code was sent
// to. The proof carries only the destination's HMAC, never the
// plaintext, so the identifier cannot be recovered from it and the body
// is the only place it can come from. Resubmission is safe because
// sign-up recomputes the binding HMAC from the submitted identifier and
// refuses unless it equals the proof's: a client cannot sign up an
// identifier it did not receive a code for.
export const signUpRequestSchema = z.object({
  verificationToken: z.string().min(1),
  identifier: z.string().min(1),
  password: z.string().min(1),
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

// S3 account management (plan slice S3). The schemas immediately below
// are the books shapes from packages/contracts/src/user/schemas.ts,
// retained verbatim as the provenance record. They are NOT the live
// wire shapes: the route layer validates against the named live-wire
// schemas further down (changePasswordBodySchema,
// listSessionsResponseSchema, revokeSessionRouteParamsSchema), and
// D-AUTH-12 in docs/decisions/auth-divergence-log.md records why the
// two differ and that adopting the books shapes needs its own ruling.
//
// Change email is deliberately absent: books has no change-email or
// identifier-management route (its PATCH /users/me updates name only),
// so there is no shape to take. That element needs a ruling before it
// has a contract (issue #112).
// Books PASSWORD_MIN_LENGTH (packages/contracts/src/user/constants.ts:
// 8, with a 72-byte ceiling checked in validatePassword). Held here as
// a literal because contracts may import only zod and ./errors.js
// (D-0004); contracts.test.ts asserts it equals
// authPolicy.password.minLength, so the two cannot drift apart.
export const passwordMinLength = 8;

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1),
  // Books enforces PASSWORD_MIN_LENGTH here and the 72-byte ceiling in
  // validatePassword (D-AUTH-05); the ceiling stays a service rule so a
  // weak password is refused before any proof is consumed.
  newPassword: z.string().min(passwordMinLength),
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

// Books SessionItemSchema. `current` marks the session making the
// request; the route layer sets it, a client never sends it.
export const sessionItemSchema = z.object({
  id: z.string().uuid(),
  platform: z.enum(["web", "mobile"]),
  deviceName: z.string().nullable(),
  ipAddress: z.string().nullable(),
  createdAt: z.string().datetime(),
  lastUsedAt: z.string().datetime(),
  current: z.boolean(),
});
export type SessionItem = z.infer<typeof sessionItemSchema>;

// Books answers a bare array here, not an envelope.
export const sessionsListResponseSchema = z.array(sessionItemSchema);
export type SessionsListResponse = z.infer<typeof sessionsListResponseSchema>;

// DELETE /sessions/{id}: books validates the path param as a uuid.
export const revokeSessionParamsSchema = z.object({
  id: z.string().uuid(),
});
export type RevokeSessionParams = z.infer<typeof revokeSessionParamsSchema>;

// S3 reset (issue #12, plan 4.4 FORGET_PASSWORD). The proof the
// forgot-password flow issued for the identifier, the identifier it was issued
// for, and the new password. The password's floor is the same literal as
// change-password: the ceiling stays a service rule so a weak password is
// refused before any proof is consumed (D-AUTH-05).
export const resetPasswordRequestSchema = z.object({
  verificationToken: z.string().min(1),
  identifier: z.string().min(1),
  // Non-empty, not the strength floor: a seven-character password used to die
  // in the validation hook as VALIDATION_ERROR, so D-AUTH-05's WEAK_PASSWORD
  // answer was unreachable on this route. Strength is a service rule and it
  // stays one - the service validates before any proof is consumed, which is
  // the property that matters (dual 6560393933 and 6560415054, blocking 2).
  newPassword: z.string().min(1),
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

// The count of sessions the reset ended, including the caller's own: the
// number a client shows as "signed out everywhere".
export const resetPasswordResponseSchema = z.object({
  revoked: z.number().int().nonnegative(),
});
export type ResetPasswordResponse = z.infer<typeof resetPasswordResponseSchema>;

// S3 identifier removal (issue #12). The id travels in the path and the fresh
// re-authentication proof travels in a header, so a credential never sits in a
// body a proxy or an access log records.
// Still `.min(1)`, not `.uuid()`, and the shape is enforced where it belongs
// for now: `identifiers/service.ts` checks it before the store and answers the
// same VALIDATION_ERROR an unknown id gets, so a malformed id never reaches the
// uuid column (review finding 2, cured there). Pinning the schema here would
// also be correct and would make the contract say it, but it changes the
// generated OpenAPI snapshot and clients, which needs a `pnpm codegen` run that
// this sandbox cannot do - so that pin, if it is wanted, rides a codegen-
// carrying slice rather than this one.
export const removeIdentifierParamsSchema = z.object({
  identifierId: z.string().min(1),
});
export type RemoveIdentifierParams = z.infer<typeof removeIdentifierParamsSchema>;

export const removeIdentifierHeadersSchema = z.object({
  "x-reauth-proof": z.string().min(1),
});
export type RemoveIdentifierHeaders = z.infer<typeof removeIdentifierHeadersSchema>;

export const removeIdentifierResponseSchema = z.object({
  removed: z.literal(true),
});
export type RemoveIdentifierResponse = z.infer<typeof removeIdentifierResponseSchema>;

// S3 identifier add (issue #12). Same shape as removal: the fresh
// re-authentication proof travels in a header, so a credential never sits in a
// body a proxy or an access log records. The identifier is one raw string and
// the rules module classifies it, exactly as sign-up, sign-in and reset do, so
// the add path cannot accept a value those paths would refuse.
export const addIdentifierRequestSchema = z.object({
  identifier: z.string().min(1),
});
export type AddIdentifierRequest = z.infer<typeof addIdentifierRequestSchema>;

export const addIdentifierHeadersSchema = z.object({
  "x-reauth-proof": z.string().min(1),
});
export type AddIdentifierHeaders = z.infer<typeof addIdentifierHeadersSchema>;

// Owner-approved policy, register #420 comment 8253385924 section 3B (recorded
// as D-AUTH-11): a new identifier is stored unverified and cannot sign in or
// reset until it is verified, so the response says `verified: false` rather
// than implying the method already works. The ruling is on the rule, not on any
// pull request at its head.
export const addIdentifierResponseSchema = z.object({
  id: z.string(),
  type: z.string(),
  verified: z.literal(false),
});
export type AddIdentifierResponse = z.infer<typeof addIdentifierResponseSchema>;

// #424: the live wire shapes of the converted protected routes, moved here
// verbatim from the route files so the route-convention guard can pass them
// without a wire change. They deliberately do not reuse the books shapes
// above where those differ from what ships: changePasswordRequestSchema's
// minimum would answer a short new password with the validation envelope
// instead of WEAK_PASSWORD (D-AUTH-05 keeps strength a service rule, as
// resetPasswordRequestSchema already does), sessionItemSchema is not the
// session-list row this API returns, and revokeSessionParamsSchema names the
// param `id` and pins it to a uuid where the live route answers a malformed
// sessionId with the same 401 as an unknown one.
export const changePasswordBodySchema = z.object({
  currentPassword: z.string(),
  newPassword: z.string(),
});
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;

export const changePasswordResponseSchema = z.object({
  revoked: z.number(),
});
export type ChangePasswordResponse = z.infer<typeof changePasswordResponseSchema>;

export const sessionSummarySchema = z.object({
  id: z.string(),
  platform: z.string(),
  createdAt: z.string(),
  idleExpiresAt: z.string(),
  absoluteExpiresAt: z.string(),
  revokedAt: z.string().nullable(),
  current: z.boolean(),
});
export type SessionSummary = z.infer<typeof sessionSummarySchema>;

export const listSessionsResponseSchema = z.object({
  sessions: z.array(sessionSummarySchema),
  truncated: z.boolean(),
});
export type ListSessionsResponse = z.infer<typeof listSessionsResponseSchema>;

export const revokeSessionRouteParamsSchema = z.object({
  sessionId: z.string(),
});
export type RevokeSessionRouteParams = z.infer<
  typeof revokeSessionRouteParamsSchema
>;

/** Sign-out and revoke answer a bare boolean, as they always have. */
export const authBooleanResponseSchema = z.boolean();

export const signOutAllResponseSchema = z.object({
  revoked: z.number().int(),
});
export type SignOutAllResponse = z.infer<typeof signOutAllResponseSchema>;

// GET /auth/me (#424 cure): the live-wire identity the route has always
// answered, named in contracts so the route file declares it instead of
// inlining a z.object the guard rejects. Identity and session only: the
// security version requireAuth authorised against is not a response field.
export const currentIdentityResponseSchema = z.object({
  identityId: z.string(),
  sessionId: z.string(),
});
export type CurrentIdentityResponse = z.infer<
  typeof currentIdentityResponseSchema
>;
