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
  SESSION_REVOKED: "تم إلغاء جلستك. يرجى تسجيل الدخول مجددًا.",
  SESSION_EXPIRED: "انتهت صلاحية جلستك. يرجى تسجيل الدخول مجددًا.",
  REFRESH_REUSE_DETECTED:
    "تم اكتشاف مشكلة أمنية. يرجى تسجيل الدخول مجددًا.",
  WEAK_PASSWORD: "كلمة المرور لا تستوفي الحد الأدنى من المتطلبات.",
  VALIDATION_ERROR: "الطلب غير صالح.",
};
