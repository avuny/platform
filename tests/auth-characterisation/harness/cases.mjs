/**
 * Case catalogue for S0 (plan section 7, S0 covers list).
 * classification: "keep" = assert books behaviour on both targets;
 * "fix" = deliberate difference, ID in docs/decisions/auth-divergence-log.md,
 * suite asserts old on books, new on ERP. Measured against the local rig
 * 2026-12-22 (README.md); no case remains unclassified. D-AUTH-05..08 are
 * fixes from that measurement, ruled by Khaled 2026-12-22 like every
 * behaviour change.
 */
export const CASES = [
  { id: "signup-happy", area: "sign-up", classification: "keep" },
  { id: "signup-duplicate-identifier", area: "sign-up", classification: "keep", note: "suppressed delivery; duplicate create surfaces as INVALID_CREDENTIALS 401, never IDENTIFIER_ALREADY_EXISTS" },
  { id: "identifier-classification", area: "identifiers", classification: "fix", divergence: "D-AUTH-06", note: "books HTTP identifier schema is email-only (422 VALIDATION_ERROR for phone/username) although the internal classifier supports all three" },
  { id: "weak-password", area: "password", classification: "fix", divergence: "D-AUTH-05", note: "measured: <8 chars 422 VALIDATION_ERROR; >72 bytes 422 WEAK_PASSWORD on change/reset but 401 INVALID_CREDENTIALS + burnt proof on sign-up" },
  { id: "signin-happy", area: "sign-in", classification: "keep" },
  { id: "signin-wrong-password", area: "sign-in", classification: "keep" },
  { id: "signin-unknown-identifier", area: "sign-in", classification: "keep", note: "anti-enumeration + dummy-hash timing (service-level in S1)" },
  { id: "signin-throttle-identifier", area: "throttle", classification: "fix", divergence: "D-AUTH-04" },
  { id: "signin-throttle-ip", area: "throttle", classification: "fix", divergence: "D-AUTH-04" },
  { id: "otp-issue-verify", area: "otp", classification: "fix", divergence: "D-AUTH-07", note: "measured: same challenge+code re-verifies and re-issues a proof until consumed" },
  { id: "otp-attempt-cap", area: "otp", classification: "keep" },
  { id: "otp-expiry", area: "otp", classification: "keep" },
  { id: "otp-cooldown", area: "otp", classification: "keep" },
  { id: "otp-hourly-limits", area: "otp", classification: "keep" },
  { id: "otp-anti-enumeration", area: "otp", classification: "keep" },
  { id: "otp-failed-send", area: "otp", classification: "fix", divergence: "D-AUTH-01", note: "measured: 500 SERVER_ERROR (not OTP_DELIVERY_FAILED 502), challenge live, otp.sent success row written" },
  { id: "proof-single-use", area: "proof", classification: "keep" },
  { id: "refresh-rotate", area: "sessions", classification: "keep" },
  { id: "refresh-reuse", area: "sessions", classification: "fix", divergence: "D-AUTH-04" },
  { id: "sign-out", area: "sessions", classification: "keep" },
  { id: "sign-out-all", area: "sessions", classification: "keep" },
  { id: "session-list-revoke", area: "sessions", classification: "keep" },
  { id: "password-change", area: "password", classification: "keep" },
  { id: "password-reset", area: "password", classification: "keep" },
  { id: "suspended-account", area: "accounts", classification: "fix", divergence: "D-AUTH-08", note: "measured: suspension does not revoke sessions; refresh still rotates for a suspended user (new access token then rejected)" },
  { id: "error-codes-statuses", area: "errors", classification: "keep", note: "snapshot-pinned" },
  { id: "audit-keys-payloads", area: "audit", classification: "fix", divergence: "D-AUTH-02" },
  { id: "audit-dead-org-keys", area: "audit", classification: "fix", divergence: "D-AUTH-03", note: "measured: DB event_type format check rejects ORGANIZATION_* outright" },
];
