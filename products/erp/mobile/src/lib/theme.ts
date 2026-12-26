// Theme mode resolution. Values live in global.css; this module only
// decides which palette applies. Same contract as erp/web.
export const themeStorageKey = "erp-mobile:theme";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const isThemeMode = (value: unknown): value is ThemeMode =>
  value === "light" || value === "dark" || value === "system";

export const resolveTheme = (
  mode: ThemeMode,
  systemPrefersDark: boolean,
): ResolvedTheme =>
  mode === "system" ? (systemPrefersDark ? "dark" : "light") : mode;

export const nextThemeMode = (mode: ThemeMode): ThemeMode =>
  mode === "system" ? "light" : mode === "light" ? "dark" : "system";

export const resolveStoredThemeMode = (stored: unknown): ThemeMode =>
  isThemeMode(stored) ? stored : "system";
