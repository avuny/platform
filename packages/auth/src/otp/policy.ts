// S2 OTP policy. Values from books config where books has them
// (apps/server/src/api/modules/otp: OTP_TTL, OTP_RESEND_COOLDOWN,
// OTP_MAX_ATTEMPTS, OTP_MAX_SENDS_PER_HOUR, OTP_MAX_SENDS_PER_IP_PER_HOUR,
// VERIFICATION_TOKEN_TTL), with the plan's own additions marked.
export const otpPolicy = {
  /** Books OTP_TTL. */
  codeTtlSeconds: 10 * 60,
  /** Books OTP_RESEND_COOLDOWN. */
  resendCooldownSeconds: 60,
  /** Books OTP_MAX_ATTEMPTS. */
  maxAttempts: 5,
  /** Books OTP_MAX_SENDS_PER_HOUR, per identifier and purpose. */
  identifierSendCapPerHour: 5,
  /** Books OTP_MAX_SENDS_PER_IP_PER_HOUR. */
  ipSendCapPerHour: 20,
  /** Books VERIFICATION_TOKEN_TTL. */
  proofTtlSeconds: 15 * 60,
} as const;
