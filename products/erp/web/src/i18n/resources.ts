// Shell translations. Contracts carry keys only; copy lives here
// with en/ar leaf-key parity enforced by resources.test.ts.
// ICU message format (plurals) via i18next-icu, books pattern.
export const en = {
  shell: {
    appName: "ERP",
    skipToContent: "Skip to content",
    home: "Home",
    dashboard: "Dashboard",
    signIn: "Sign in",
    language: "Language",
    theme: "Theme",
    themeLight: "Light",
    themeDark: "Dark",
    themeSystem: "System",
    welcomeTitle: "ERP workspace",
    welcomeBody:
      "Shell scaffold: routing, English/Arabic RTL, dark/light theme roles, and the email-only sign-in shell. Domain screens land in later slices.",
    protectedTitle: "Dashboard",
    protectedBody: "Protected shell area. Sign-in completes once the auth contracts merge.",
    notFoundTitle: "Page not found",
    notFoundBody: "The page you requested does not exist.",
    errorTitle: "Something went wrong",
    errorBody: "The shell hit an unexpected error.",
    retry: "Retry",
    backHome: "Back to home",
  },
  auth: {
    signInTitle: "Sign in",
    signInBody: "Use your work email to continue.",
    email: "Email",
    emailPlaceholder: "you@company.com",
    password: "Password",
    submit: "Sign in",
    submitting: "Signing in…",
    notConfigured:
      "Sign-in is not wired yet: it activates when the auth contracts and erp/api merge.",
    invalidCredentials: "Email or password is incorrect.",
    emailRequired: "Email is required.",
    emailInvalid: "Enter a valid email address.",
    passwordRequired: "Password is required.",
    passwordTooShort: "Password must be at least {min} characters.",
  },
  admin: {
    title: "Admin",
    accessDenied: "You do not have access to this area.",
    listEmpty: "Nothing to show yet.",
    search: "Search",
  },
} as const;

export type Resources = typeof en;

export const ar: { [K in keyof Resources]: Record<keyof Resources[K], string> } = {
  shell: {
    appName: "ERP",
    skipToContent: "تخطَّ إلى المحتوى",
    home: "الرئيسية",
    dashboard: "لوحة التحكم",
    signIn: "تسجيل الدخول",
    language: "اللغة",
    theme: "المظهر",
    themeLight: "فاتح",
    themeDark: "داكن",
    themeSystem: "النظام",
    welcomeTitle: "مساحة عمل ERP",
    welcomeBody:
      "هيكل أولي: التوجيه، والعربية مع الاتجاه من اليمين لليسار، وأدوار المظهر الداكن والفاتح، وشاشة تسجيل الدخول بالبريد الإلكتروني. تصل شاشات المجال في مراحل لاحقة.",
    protectedTitle: "لوحة التحكم",
    protectedBody: "منطقة محمية. يكتمل تسجيل الدخول عند دمج عقود المصادقة.",
    notFoundTitle: "الصفحة غير موجودة",
    notFoundBody: "الصفحة المطلوبة غير موجودة.",
    errorTitle: "حدث خطأ ما",
    errorBody: "واجه الهيكل خطأ غير متوقع.",
    retry: "إعادة المحاولة",
    backHome: "العودة إلى الرئيسية",
  },
  auth: {
    signInTitle: "تسجيل الدخول",
    signInBody: "استخدم بريد العمل للمتابعة.",
    email: "البريد الإلكتروني",
    emailPlaceholder: "you@company.com",
    password: "كلمة المرور",
    submit: "تسجيل الدخول",
    submitting: "جارٍ تسجيل الدخول…",
    notConfigured:
      "تسجيل الدخول غير موصّل بعد: يُفعَّل عند دمج عقود المصادقة وواجهة erp/api.",
    invalidCredentials: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    emailRequired: "البريد الإلكتروني مطلوب.",
    emailInvalid: "أدخل عنوان بريد إلكتروني صالحًا.",
    passwordRequired: "كلمة المرور مطلوبة.",
    passwordTooShort: "يجب أن تكون كلمة المرور {min} أحرف على الأقل.",
  },
  admin: {
    title: "الإدارة",
    accessDenied: "ليس لديك صلاحية الوصول إلى هذه المنطقة.",
    listEmpty: "لا يوجد ما يُعرض بعد.",
    search: "بحث",
  },
};
