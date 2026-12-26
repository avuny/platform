// Hermes lacks Intl.PluralRules; the polyfill must load before
// i18n/ICU so Arabic plural selection works on device
// (surfaces/mobile/AGENTS.md, issue #36).
import "intl-pluralrules";
import { defaultLocale, type Locale } from "@avuny/i18n";
import i18next from "i18next";
import ICU from "i18next-icu";
import { initReactI18next } from "react-i18next";
import { ar, en } from "./resources";

// Bundled shell namespaces only; feature namespaces land with their
// slices. Contracts carry keys only (D-0004); copy lives here.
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
