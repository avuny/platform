import { defaultLocale, type Locale } from "@avuny/i18n";
import i18next from "i18next";
import ICU from "i18next-icu";
import { initReactI18next } from "react-i18next";
import { ar, en } from "./resources.js";

// Bundled shell namespaces only (frontend-standards §3.8: no unused
// http-backend, no 62 namespaces up front). Feature namespaces are
// added with their slices.
export const initI18n = (locale: Locale): typeof i18next => {
  if (!i18next.isInitialized) {
    void i18next
      .use(ICU)
      .use(initReactI18next)
      .init({
        lng: locale,
        fallbackLng: defaultLocale,
        resources: {
          en: { translation: en },
          ar: { translation: ar },
        },
        interpolation: { escapeValue: false },
      });
  }
  return i18next;
};

export { i18next };
