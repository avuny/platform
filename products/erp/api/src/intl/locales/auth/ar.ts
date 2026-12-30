import type { AuthErrorCode } from "@avuny/auth/contracts";

// Auth namespace catalogue (books pattern:
// apps/server/src/api/intl/locales/auth/ar.json). Wording follows
// books where the code exists there. Parity with en.ts is enforced
// by the Record type: a missing code fails the build.
export const authErrorsAr: Record<AuthErrorCode, string> = {
  INVALID_CREDENTIALS: "المعرّف أو كلمة المرور غير صحيحة.",
  ACCOUNT_SUSPENDED: "تم تعليق هذا الحساب.",
  TOO_MANY_ATTEMPTS: "محاولات فاشلة كثيرة جدًا. يرجى المحاولة لاحقًا.",
  SESSION_NOT_FOUND: "الجلسة غير موجودة.",
  REFRESH_TOKEN_INVALID: "انتهت صلاحية جلستك. يرجى تسجيل الدخول مجددًا.",
  REFRESH_TOKEN_REUSED: "تم اكتشاف مشكلة أمنية. يرجى تسجيل الدخول مجددًا.",
  UNAUTHENTICATED: "يلزم تسجيل الدخول.",
  WEAK_PASSWORD: "كلمة المرور لا تستوفي الحد الأدنى من المتطلبات.",
  INVALID_CURRENT_PASSWORD: "كلمة المرور الحالية غير صحيحة.",
  VALIDATION_ERROR: "الطلب غير صالح.",
  OTP_INVALID: "هذا الرمز غير صحيح.",
  OTP_EXPIRED: "انتهت صلاحية هذا الرمز. اطلب رمزًا جديدًا.",
  OTP_ATTEMPTS_EXCEEDED: "رموز خاطئة كثيرة. اطلب رمزًا جديدًا.",
  OTP_RESEND_TOO_SOON: "يرجى الانتظار قبل طلب رمز آخر.",
  OTP_RATE_LIMITED: "تم طلب رموز كثيرة جدًا. يرجى المحاولة لاحقًا.",
  OTP_DELIVERY_FAILED: "تعذّر إرسال الرمز. يرجى المحاولة مرة أخرى.",
  VERIFICATION_TOKEN_INVALID: "انتهت صلاحية هذا التحقق. اطلب رمزًا جديدًا.",
  // Same rule as the English: true for the only method and for the primary one.
  LAST_IDENTIFIER:
    "لا يمكنك حذف وسيلة تسجيل الدخول هذه. احتفظ بوسيلة واحدة على الأقل، وأضف وسيلة أخرى قبل حذف وسيلتك الأساسية.",
};
