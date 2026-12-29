import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { setZodLocale } from "@avuny/zod";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as SecureStore from "expo-secure-store";
import { I18nManager, useColorScheme } from "react-native";
import { Uniwind } from "uniwind";
import { i18next, initI18n } from "../i18n/index";
import {
  directionForLocale,
  languageStorageKey,
  resolveStoredLocale,
} from "./language";
import {
  resolveStoredThemeMode,
  resolveTheme,
  themeStorageKey,
  type ThemeMode,
} from "./theme";
import type { Locale } from "@avuny/i18n";
import { commitPreference, createRestoreGuard } from "./preference";

// Provider order (issue #36): query -> i18n -> theme -> adapters ->
// router. Cross-cutting client state is providers only, no global
// store. Locale and theme mode persist in SecureStore (same store
// as tokens, no AsyncStorage) so a switch to Arabic survives the
// reload that I18nManager.forceRTL needs and a chosen light/dark
// mode survives restart (issue #36).
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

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

const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [locale, setLocaleState] = useState<Locale>(() =>
    resolveStoredLocale(undefined),
  );

  // Restore the persisted locale on boot: after a switch + reload
  // this is what brings Arabic (and the forceRTL flag set below)
  // back, so EN/AR captures run on the shipped head unmodified.
  const localeRestore = useRef(createRestoreGuard()).current;

  useEffect(() => {
    let cancelled = false;
    const startedAt = localeRestore.start();
    void SecureStore.getItemAsync(languageStorageKey)
      .then((stored) => {
        // A restore that lost the race must not overwrite the user's choice.
        if (!cancelled && localeRestore.shouldApply(startedAt) && stored) {
          setLocaleState(resolveStoredLocale(stored));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [localeRestore]);

  // Persist first, then change state. The state change is what makes the
  // effect below call I18nManager.forceRTL, and a forced RTL flip restarts
  // the activity on Android - if the write is still in flight when that
  // happens the choice is lost and the next boot comes up in English again.
  // The Arabic cells failed exactly that way (run 52176470337): the tap
  // landed, the copy switched, and after the relaunch the app was English.
  const setLocale = useCallback((next: Locale) => {
    localeRestore.touch();
    void commitPreference(
      () => SecureStore.setItemAsync(languageStorageKey, next),
      () => setLocaleState(next),
    );
  }, []);

  useEffect(() => {
    initI18n(locale);
    setZodLocale(locale);
    void i18next.changeLanguage(locale);
    // I18nManager.forceRTL only applies after reload; set the flag
    // so the next boot is RTL, and rely on logical layout meanwhile.
    I18nManager.allowRTL(true);
    if (I18nManager.isRTL !== (directionForLocale(locale) === "rtl")) {
      I18nManager.forceRTL(directionForLocale(locale) === "rtl");
    }
  }, [locale]);

  return (
    <LanguageContext.Provider value={{ locale, setLocale }}>
      {children}
    </LanguageContext.Provider>
  );
};

const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [mode, setModeState] = useState<ThemeMode>("system");
  const system = useColorScheme();

  // Restore the persisted mode on boot, mirroring locale restore.
  const themeRestore = useRef(createRestoreGuard()).current;

  useEffect(() => {
    let cancelled = false;
    const startedAt = themeRestore.start();
    void SecureStore.getItemAsync(themeStorageKey)
      .then((stored) => {
        if (!cancelled && themeRestore.shouldApply(startedAt) && stored) {
          setModeState(resolveStoredThemeMode(stored));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [themeRestore]);

  const setMode = useCallback((next: ThemeMode) => {
    themeRestore.touch();
    void commitPreference(
      () => SecureStore.setItemAsync(themeStorageKey, next),
      () => setModeState(next),
    );
  }, []);

  useEffect(() => {
    Uniwind.setTheme(resolveTheme(mode, system === "dark"));
  }, [mode, system]);

  return (
    <ThemeContext.Provider value={{ mode, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const AppProviders = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <LanguageProvider>
      <ThemeProvider>{children}</ThemeProvider>
    </LanguageProvider>
  </QueryClientProvider>
);
