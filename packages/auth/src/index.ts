export * from "./errors.js";
export * from "./rules.js";
export * from "./types.js";
export type { AuthDeps, AuthKeys, AuthStore } from "./ports.js";
export { createAuthService, type AuthService, type SessionTokens, type SignInInput } from "./service.js";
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
// A composition root redeems proofs; it never mints codes or signs them,
// so only the verifier and the types are public here.
export { verifyProof, PROOF_TYPE, type OtpPurpose, type ProofPayload } from "./crypto/otp.js";
