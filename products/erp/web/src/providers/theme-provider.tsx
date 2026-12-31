import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  isThemeMode,
  resolveTheme,
  themeStorageKey,
  type ThemeMode,
} from "../lib/theme.js";

// Split out of src/lib/providers.tsx (#324 support slice, books
// providers shape); behaviour unchanged.
interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeState>({
  mode: "system",
  setMode: () => undefined,
});

export const useTheme = (): ThemeState => useContext(ThemeContext);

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
