import { type Locale } from "@avuny/i18n";
import { setZodLocale } from "@avuny/zod";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { i18next } from "../i18n/index.js";
import {
  directionForLocale,
  languageStorageKey,
  resolveStoredLocale,
} from "../lib/language.js";

// Cross-cutting client state is providers only, no global store
// (frontend-standards §2). Split out of src/lib/providers.tsx (#324
// support slice, books providers shape); behaviour unchanged.
interface LanguageState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const LanguageContext = createContext<LanguageState>({
  locale: "en",
  setLocale: () => undefined,
});

export const useLanguage = (): LanguageState => useContext(LanguageContext);

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [locale, setLocaleState] = useState<Locale>(() =>
    resolveStoredLocale(localStorage.getItem(languageStorageKey)),
  );

  const setLocale = useCallback((next: Locale) => {
    localStorage.setItem(languageStorageKey, next);
    setLocaleState(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = directionForLocale(locale);
    setZodLocale(locale);
    void i18next.changeLanguage(locale);
  }, [locale]);

  return (
    <LanguageContext.Provider value={{ locale, setLocale }}>
      {children}
    </LanguageContext.Provider>
  );
};

