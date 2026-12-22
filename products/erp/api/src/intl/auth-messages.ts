import type { AuthErrorCode } from "@avuny/auth/contracts";
import { authErrorsAr } from "./locales/auth/ar.js";
import { authErrorsEn } from "./locales/auth/en.js";

// Product api intl layer (books pattern: server intl owns message
// catalogues per namespace; contracts carry codes + stable message
// keys only). Locale resolution belongs to @avuny/i18n
// (resolveLocale); that package is still in PR #24, so this minimal
// Accept-Language pick is a named stub to replace with
// @avuny/i18n resolveLocale once #24 merges — do not grow it.
const catalogues = { en: authErrorsEn, ar: authErrorsAr } as const;
type Locale = keyof typeof catalogues;

function resolveLocaleStub(header: string | null): Locale {
  if (!header) return "en";
  for (const part of header.split(",")) {
    const language = part.trim().split(";")[0]?.toLowerCase().split("-")[0];
    if (language === "en" || language === "ar") return language;
  }
  return "en";
}

export function translateAuthError(
  error: AuthErrorCode,
  acceptLanguage: string | null,
): string {
  return catalogues[resolveLocaleStub(acceptLanguage)][error];
}
