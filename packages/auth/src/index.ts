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
export type { OtpStore, OtpChallengeRecord, OtpDelivery, OtpDeliveryInput } from "./otp/ports.js";
export { otpPolicy } from "./otp/policy.js";
export { createOtpRoutes, type OtpRoutesOptions } from "./otp/routes.js";
export {
  generateOtpCode,
  hashOtpCode,
  verifyOtpHash,
  signProof,
  verifyProof,
  PROOF_TYPE,
  type OtpPurpose,
  type ProofPayload,
} from "./crypto/otp.js";
