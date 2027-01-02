export * from "./errors.js";
export * from "./rules.js";
export * from "./types.js";
export type { AuthDeps, AuthKeys, AuthStore } from "./ports.js";
export {
  createAuthService, type AuthenticatedCaller, type AuthService,
  type SessionTokens, type SignInInput,
} from "./service.js";
export {
  hashPassword,
  verifyPassword,
  verifyDummyPassword,
  needsRehash,
  dummyHashFor,
  PBKDF2_ITERATIONS,
} from "./crypto/password.js";
export { createOtpService, type OtpService, type OtpKeys } from "./otp/service.js";
export type {
  OtpStore, OtpChallengeRecord, OtpDelivery, OtpDeliveryInput, CreateChallengeOutcome,
} from "./otp/ports.js";
export { otpPolicy } from "./otp/policy.js";
export {
  createSignUpService,
  type SignUpService,
  type SignUpKeys,
  type SignUpInput,
  type SignUpResult,
} from "./signup/service.js";
export type { SignUpStore } from "./signup/ports.js";
// S3 account management (issue #12). Exported so a composition root can build
// the two services the account routes take: the reset service redeems a
// forgotten-password proof, the identifier service removes a sign-in method
// behind a session-bound re-authentication proof.
export {
  createResetService,
  type ResetInput,
  type ResetKeys,
  type ResetService,
} from "./reset/service.js";
// #383: proof issuance, the half the account endpoints needed to be reachable
// from a mounted client at all.
export {
  createIssuanceService,
  type IssuanceService,
  type SendInput,
  type SendResult,
} from "./issuance/service.js";
export {
  createIdentifierService,
  type AddIdentifierInput,
  type IdentifierKeys,
  type IdentifierService,
  type RemoveIdentifierInput,
} from "./identifiers/service.js";
// A composition root redeems proofs; it never mints codes or signs them,
// so only the verifier and the types are public here.
export { verifyProof, PROOF_TYPE, type OtpPurpose, type ProofPayload } from "./crypto/otp.js";
