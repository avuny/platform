/**
 * Native capture matrix (issue #65, ungated prep slice assigned in
 * Fleet Sync #6 fleet post 8074098710): data only — no React Native
 * rendering, no Storybook dependency, no host import. Derived from
 * the board manifest so the capture leg cannot drift from the board
 * leg: every manifest entry × state is photographed in EN/AR ×
 * dark/light on the erp/mobile host once that host lands (#36 /
 * PR #179, superseding closed-unmerged PR #61). Until then this
 * file claims no native rendering and no captures.
 *
 * Route contract (Khaled decision 4, delta 141 / 8073691850):
 * emulator/EAS native captures are accepted; an Expo-web layout
 * proof is not a native capture and never satisfies a cell.
 */
import {
  boardManifest,
  type BoardEntryKind,
  type BoardLocale,
  type BoardTheme,
} from "./board-manifest";

export const captureLocales = ["en", "ar"] as const satisfies readonly BoardLocale[];
export const captureThemes = ["dark", "light"] as const satisfies readonly BoardTheme[];

/** Ruled capture route: what may satisfy a cell, and what may not. */
export const captureRoute = {
  accepted: ["emulator", "eas"] as const,
  banned: ["expo-web"] as const,
  /**
   * Per-cell inspection before a capture counts as evidence:
   * the exact labelled fixture copy for the cell's locale is
   * visible, layout direction matches the cell, Arabic copy is
   * read (not just rendered), and colours come from theme roles.
   */
  inspection: [
    "exact-labelled-copy-visible",
    "direction-matches-cell",
    "arabic-inspected",
    "theme-roles-not-values",
  ] as const,
} as const;

export type CaptureCell = {
  entryId: string;
  kind: BoardEntryKind;
  state: string;
  locale: BoardLocale;
  theme: BoardTheme;
  direction: "ltr" | "rtl";
  /** Stable capture filename: `<id>--<state>--<locale>--<theme>.png`. */
  fileName: string;
  /** Exact labelled fixture copy the capture must show. */
  copy: Record<string, string>;
};

export const captureMatrix: readonly CaptureCell[] = boardManifest.flatMap(
  (entry) =>
    entry.states.flatMap((state) =>
      captureLocales.flatMap((locale) =>
        captureThemes.map((theme) => ({
          entryId: entry.id,
          kind: entry.kind,
          state,
          locale,
          theme,
          direction: entry.direction[locale],
          fileName: `${entry.id}--${state}--${locale}--${theme}.png`,
          copy: entry.copy[locale],
        })),
      ),
    ),
);
