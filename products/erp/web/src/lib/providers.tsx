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
} from "./language.js";
import {
  isThemeMode,
  resolveTheme,
  themeStorageKey,
  type ThemeMode,
} from "./theme.js";

// Cross-cutting client state is providers only, no global store
// (frontend-standards §2). Order in main.tsx: query -> language/dir
// -> theme -> router.
interface LanguageState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

const LanguageContext = createContext<LanguageState>({
  locale: "en",
  setLocale: () => undefined,
});

const ThemeContext = createContext<ThemeState>({
  mode: "system",
  setMode: () => undefined,
});

export const useLanguage = (): LanguageState => useContext(LanguageContext);
export const useTheme = (): ThemeState => useContext(ThemeContext);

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

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    const stored = localStorage.getItem(themeStorageKey);
    return isThemeMode(stored) ? stored : "system";
  });

  const setMode = useCallback((next: ThemeMode) => {
    localStorage.setItem(themeStorageKey, next);
    setModeState(next);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(
        mode,
        media.matches,
      );
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode]);

  return (
    <ThemeContext.Provider value={{ mode, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
};
