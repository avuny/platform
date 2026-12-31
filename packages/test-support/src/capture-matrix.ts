/**
 * Shared EN/AR x light/dark capture matrix (#84 captures tier).
 *
 * Every product harness that captures screens must cover the same
 * four combinations with the same direction mapping and the same
 * file naming, so captures from different surfaces stay comparable
 * and a missing combination is a test failure, not a review catch.
 * The matrix lives here, once; harnesses iterate it instead of
 * hand-rolling locale/theme arrays (erp/web smoke was the first
 * hand-rolled copy). No pixel-diff: captures are human-inspected
 * at the exact head (books #1319).
 */
export type CaptureLocale = "en" | "ar"
export type CaptureTheme = "light" | "dark"
export type CaptureDirection = "ltr" | "rtl"

export interface CaptureMatrixEntry {
  locale: CaptureLocale
  theme: CaptureTheme
  /** Expected `dir` on <html> for this locale. */
  dir: CaptureDirection
  /** Stable label for test titles, e.g. "ar dark". */
  label: string
}

export const CAPTURE_LOCALES: readonly CaptureLocale[] = ["en", "ar"]
export const CAPTURE_THEMES: readonly CaptureTheme[] = ["light", "dark"]

export function captureDirection(locale: CaptureLocale): CaptureDirection {
  return locale === "ar" ? "rtl" : "ltr"
}

/**
 * The full matrix, locale-major: en light, en dark, ar light,
 * ar dark. Order is part of the contract so capture listings and
 * test reports read the same on every surface.
 */
export function captureMatrix(): CaptureMatrixEntry[] {
  return CAPTURE_LOCALES.flatMap((locale) =>
    CAPTURE_THEMES.map((theme) => ({
      locale,
      theme,
      dir: captureDirection(locale),
      label: `${locale} ${theme}`,
    })),
  )
}

/** Capture file name for a route, e.g. "sign-in-ar-dark.png". */
export function captureFileName(
  routeName: string,
  entry: Pick<CaptureMatrixEntry, "locale" | "theme">,
): string {
  return `${routeName}-${entry.locale}-${entry.theme}.png`
}
