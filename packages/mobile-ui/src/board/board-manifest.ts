/**
 * Native board manifest (issue #65, prep leg acked in Fleet Sync #6
 * delta 52): data only — no React Native rendering, no Storybook
 * dependency, no host import. The native board in the erp/mobile
 * host (#36 / PR #179, superseding closed-unmerged PR #61)
 * consumes this manifest when that host lands and the ruled
 * emulator/EAS capture route is provisioned (Khaled decision 4,
 * Fleet Sync #6 delta 141; Expo-web banned); until then this
 * file claims no native rendering and no captures.
 *
 * Copy is fixture data with both locales spelled out per entry:
 * a board screen passes `copy[locale]` in via props, so no
 * component gains an English default (rule 70). Every entry is
 * rendered dark and light, EN (ltr) and AR (rtl) — except the
 * OTP block, whose slots stay ltr in both locales (digit order;
 * see blocks/otp.tsx).
 */
export type BoardLocale = "en" | "ar";
export type BoardTheme = "dark" | "light";
export type BoardEntryKind = "primitive" | "rnr-internal" | "block";

export type BoardEntry = {
  /** Kebab-case component/block name, matching the source file. */
  id: string;
  kind: BoardEntryKind;
  /** Source file the board renders, relative to the package root. */
  source: string;
  /** States the board must show for this entry. */
  states: readonly string[];
  /** Exact labelled fixture values per locale, passed via props. */
  copy: Record<BoardLocale, Record<string, string>>;
  themes: readonly BoardTheme[];
  /** Layout direction per locale for this entry. */
  direction: Record<BoardLocale, "ltr" | "rtl">;
};

const themes = ["dark", "light"] as const;
const direction = { en: "ltr", ar: "rtl" } as const;

function entry(
  id: string,
  kind: BoardEntryKind,
  states: readonly string[],
  en: Record<string, string>,
  ar: Record<string, string>,
): BoardEntry {
  const folder = kind === "block" ? "blocks" : "components";
  return {
    id,
    kind,
    source: `src/${folder}/${id}.tsx`,
    states,
    copy: { en, ar },
    themes,
    direction,
  };
}

export const boardManifest: readonly BoardEntry[] = [
  entry("alert", "primitive", ["default", "destructive"], { title: "Heads up", description: "Stock is running low." }, { title: "تنبيه", description: "المخزون يقترب من النفاد." }),
  entry("alert-dialog", "primitive", ["closed", "open"], { title: "Delete item?", description: "This cannot be undone.", cancel: "Cancel", confirm: "Delete" }, { title: "حذف العنصر؟", description: "لا يمكن التراجع عن هذا الإجراء.", cancel: "إلغاء", confirm: "حذف" }),
  entry("avatar", "primitive", ["image", "fallback"], { fallback: "LH", label: "Layla Hassan" }, { fallback: "لح", label: "ليلى حسن" }),
  entry("badge", "primitive", ["default", "secondary", "destructive", "outline"], { label: "Paid" }, { label: "مدفوع" }),
  entry("button", "primitive", ["default", "secondary", "outline", "ghost", "destructive", "link", "disabled", "small", "large", "icon"], { label: "Save changes" }, { label: "حفظ التغييرات" }),
  entry("card", "primitive", ["default", "with-footer"], { title: "Invoice 1042", description: "Due in 7 days", footer: "View invoice" }, { title: "فاتورة 1042", description: "تستحق خلال 7 أيام", footer: "عرض الفاتورة" }),
  entry("checkbox", "primitive", ["unchecked", "checked", "disabled", "disabled-checked"], { label: "Email me a receipt" }, { label: "أرسل لي إيصالاً بالبريد" }),
  entry("dialog", "primitive", ["closed", "open"], { title: "Edit profile", description: "Update your display name.", close: "Close" }, { title: "تعديل الملف الشخصي", description: "حدّث اسم العرض.", close: "إغلاق" }),
  entry("dropdown-menu", "primitive", ["closed", "open", "destructive-item", "disabled-item", "checkbox-item-checked", "checkbox-item-unchecked", "radio-item-selected", "radio-item-unselected", "sub-menu-open", "label-separator-shortcut"], { trigger: "Actions", edit: "Edit", duplicate: "Duplicate", remove: "Delete", refund: "Refund", groupLabel: "Invoice", emailReceipt: "Email receipt", printReceipt: "Print receipt", cash: "Cash", card: "Card", more: "More", archive: "Archive", shortcut: "⌘E" }, { trigger: "إجراءات", edit: "تعديل", duplicate: "تكرار", remove: "حذف", refund: "استرداد", groupLabel: "الفاتورة", emailReceipt: "إيصال بالبريد", printReceipt: "طباعة الإيصال", cash: "نقداً", card: "بطاقة", more: "المزيد", archive: "أرشفة", shortcut: "⌘E" }),
  entry("input", "primitive", ["empty", "filled", "disabled"], { label: "Email", placeholder: "name@company.com", value: "layla@company.com" }, { label: "البريد الإلكتروني", placeholder: "name@company.com", value: "layla@company.com" }),
  entry("label", "primitive", ["default", "disabled"], { label: "Warehouse" }, { label: "المستودع" }),
  entry("popover", "primitive", ["closed", "open"], { trigger: "Details", body: "Ships from Cairo warehouse." }, { trigger: "التفاصيل", body: "يُشحن من مستودع القاهرة." }),
  entry("select", "primitive", ["closed", "open", "selected", "disabled", "disabled-item", "group-label-separator"], { label: "Company", placeholder: "Choose a company", acme: "Acme Trading", nile: "Nile Supplies", groupLabel: "Active companies", closedBranch: "Closed branch" }, { label: "الشركة", placeholder: "اختر شركة", acme: "شركة الأفق للتجارة", nile: "النيل للتوريدات", groupLabel: "الشركات النشطة", closedBranch: "فرع مغلق" }),
  entry("separator", "primitive", ["horizontal", "vertical"], { before: "Above", after: "Below" }, { before: "أعلاه", after: "أسفله" }),
  entry("skeleton", "primitive", ["loading"], { label: "Loading invoice" }, { label: "جارٍ تحميل الفاتورة" }),
  entry("switch", "primitive", ["off", "on", "disabled", "disabled-on"], { label: "Notifications" }, { label: "الإشعارات" }),
  entry("tabs", "primitive", ["first-active", "second-active", "disabled-trigger"], { overview: "Overview", activity: "Activity", overviewBody: "Summary", activityBody: "Recent events", settings: "Settings" }, { overview: "نظرة عامة", activity: "النشاط", overviewBody: "الملخص", activityBody: "الأحداث الأخيرة", settings: "الإعدادات" }),
  entry("textarea", "primitive", ["empty", "filled", "disabled"], { label: "Notes", placeholder: "Add a note", value: "Deliver after 6 pm." }, { label: "ملاحظات", placeholder: "أضف ملاحظة", value: "التوصيل بعد الساعة 6 مساءً." }),
  entry("tooltip", "primitive", ["closed", "open"], { trigger: "Help", body: "Tax is included." }, { trigger: "مساعدة", body: "الضريبة مشمولة." }),
  entry("icon", "rnr-internal", ["default", "small", "large"], { label: "Search" }, { label: "بحث" }),
  entry("native-only-animated-view", "rnr-internal", ["mounted"], { label: "Animated container" }, { label: "حاوية متحركة" }),
  entry("text", "rnr-internal", ["default", "h1", "h2", "h3", "h4", "p", "blockquote", "code", "lead", "large", "small", "muted"], { body: "The quick brown fox." }, { body: "نص عربي للمعاينة." }),
  entry("sign-in", "block", ["empty", "filled", "pending", "error"], {
    title: "Sign in", description: "Use your work email.", "identifier.label": "Email",
    "identifier.placeholder": "name@company.com", "password.label": "Password",
    "password.placeholder": "Your password", submitLabel: "Sign in", submittingLabel: "Signing in…",
    signUpPrompt: "New here?", signUpLabel: "Create account", forgotPasswordLabel: "Forgot password?",
    errorMessage: "Email or password is incorrect.",
  }, {
    title: "تسجيل الدخول", description: "استخدم بريد العمل.", "identifier.label": "البريد الإلكتروني",
    "identifier.placeholder": "name@company.com", "password.label": "كلمة المرور",
    "password.placeholder": "كلمة المرور", submitLabel: "تسجيل الدخول", submittingLabel: "جارٍ تسجيل الدخول…",
    signUpPrompt: "جديد هنا؟", signUpLabel: "إنشاء حساب", forgotPasswordLabel: "نسيت كلمة المرور؟",
    errorMessage: "البريد أو كلمة المرور غير صحيحة.",
  }),
  {
    ...entry("otp", "block", ["empty", "partial", "complete", "focused", "error", "disabled"], {
      label: "Verification code", errorMessage: "That code is incorrect.",
    }, {
      label: "رمز التحقق", errorMessage: "هذا الرمز غير صحيح.",
    }),
    // Slots are pinned ltr in both locales: digit order (otp.tsx).
    direction: { en: "ltr", ar: "ltr" },
  },
  entry("sign-up", "block", ["email", "code", "password", "pending", "error"], {
    "stepLabel": "Step 1 of 3", "email.title": "Create account", "email.description": "Use your work email.", "email.label": "Email", "email.placeholder": "name@company.com", "email.submitLabel": "Send code", "email.submittingLabel": "Sending code…", "code.title": "Enter the code", "code.description": "We sent a code to your email.", "code.label": "Verification code", "code.submitLabel": "Verify code", "code.submittingLabel": "Verifying code…", "code.resendLabel": "Resend code", "code.changeEmailLabel": "Change email", "password.title": "Set a password", "password.description": "Choose a password for your account.", "password.label": "Password", "password.placeholder": "Your password", "password.submitLabel": "Create account", "password.submittingLabel": "Creating account…", "errorMessage": "That code is incorrect.", "noticeMessage": "Code resent.",
  }, {
    "stepLabel": "الخطوة 1 من 3", "email.title": "إنشاء حساب", "email.description": "استخدم بريد العمل.", "email.label": "البريد الإلكتروني", "email.placeholder": "name@company.com", "email.submitLabel": "إرسال الرمز", "email.submittingLabel": "جارٍ إرسال الرمز…", "code.title": "أدخل الرمز", "code.description": "أرسلنا رمزاً إلى بريدك الإلكتروني.", "code.label": "رمز التحقق", "code.submitLabel": "التحقق من الرمز", "code.submittingLabel": "جارٍ التحقق من الرمز…", "code.resendLabel": "إعادة إرسال الرمز", "code.changeEmailLabel": "تغيير البريد الإلكتروني", "password.title": "تعيين كلمة المرور", "password.description": "اختر كلمة مرور لحسابك.", "password.label": "كلمة المرور", "password.placeholder": "كلمة المرور", "password.submitLabel": "إنشاء حساب", "password.submittingLabel": "جارٍ إنشاء الحساب…", "errorMessage": "هذا الرمز غير صحيح.", "noticeMessage": "أُعيد إرسال الرمز.",
  }),
];
