// Shared Storybook board fixtures: theme + locale toolbar globals
// that web-ui and mobile-ui stories consume (#35), so every story is
// reviewed dark/light x EN/AR (RTL) from the same contract. Plain
// data only; the Storybook host wiring lands with the consuming
// packages, values stay host-owned in each app global.css.
export const storybookGlobals = {
  theme: {
    name: "Theme",
    defaultValue: "light",
    toolbar: {
      icon: "circlehollow",
      items: [
        { value: "light", title: "Light" },
        { value: "dark", title: "Dark" },
      ],
      dynamicTitle: true,
    },
  },
  locale: {
    name: "Locale",
    defaultValue: "en",
    toolbar: {
      icon: "globe",
      items: [
        { value: "en", title: "English (LTR)", dir: "ltr" },
        { value: "ar", title: "Arabic (RTL)", dir: "rtl" },
      ],
      dynamicTitle: true,
    },
  },
} as const;

export type StorybookTheme = "light" | "dark";
export type StorybookLocale = "en" | "ar";
export const localeDir = (locale: StorybookLocale): "ltr" | "rtl" =>
  locale === "ar" ? "rtl" : "ltr";
