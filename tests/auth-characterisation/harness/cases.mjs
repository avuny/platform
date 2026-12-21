/**
 * Case catalogue for S0 (plan section 7, S0 covers list).
 * classification: "keep" = assert books behaviour on both targets;
 * "fix" = deliberate difference, ID in docs/decisions/auth-divergence-log.md,
 * suite asserts old on books, new on ERP. "unclassified" must be resolved
 * before S0 is done.
 */
export const CASES = [
  { id: "signup-happy", area: "sign-up", classification: "keep" },
  { id: "signup-duplicate-identifier", area: "sign-up", classification: "keep" },
  { id: "identifier-classification", area: "identifiers", classification: "keep" },
  { id: "weak-password", area: "password", classification: "unclassified", note: "WEAK_PASSWORD status 422 measured in snapshot; plan says measure then decide" },
  { id: "signin-happy", area: "sign-in", classification: "keep" },
  { id: "signin-wrong-password", area: "sign-in", classification: "keep" },
  { id: "signin-unknown-identifier", area: "sign-in", classification: "keep", note: "anti-enumeration + dummy-hash timing (service-level in S1)" },
  { id: "signin-throttle-identifier", area: "throttle", classification: "fix", divergence: "D-AUTH-04" },
  { id: "signin-throttle-ip", area: "throttle", classification: "fix", divergence: "D-AUTH-04" },
  { id: "otp-issue-verify", area: "otp", classification: "keep" },
  { id: "otp-attempt-cap", area: "otp", classification: "keep" },
  { id: "otp-expiry", area: "otp", classification: "keep" },
  { id: "otp-cooldown", area: "otp", classification: "keep" },
  { id: "otp-hourly-limits", area: "otp", classification: "keep" },
  { id: "otp-anti-enumeration", area: "otp", classification: "keep" },
  { id: "otp-failed-send", area: "otp", classification: "fix", divergence: "D-AUTH-01" },
  { id: "proof-single-use", area: "proof", classification: "keep" },
  { id: "refresh-rotate", area: "sessions", classification: "keep" },
  { id: "refresh-reuse", area: "sessions", classification: "fix", divergence: "D-AUTH-04" },
  { id: "sign-out", area: "sessions", classification: "keep" },
  { id: "sign-out-all", area: "sessions", classification: "keep" },
  { id: "session-list-revoke", area: "sessions", classification: "keep" },
  { id: "password-change", area: "password", classification: "keep" },
  { id: "password-reset", area: "password", classification: "keep" },
  { id: "suspended-account", area: "accounts", classification: "keep" },
  { id: "error-codes-statuses", area: "errors", classification: "keep", note: "snapshot-pinned" },
  { id: "audit-keys-payloads", area: "audit", classification: "fix", divergence: "D-AUTH-02" },
  { id: "audit-dead-org-keys", area: "audit", classification: "fix", divergence: "D-AUTH-03" },
];
