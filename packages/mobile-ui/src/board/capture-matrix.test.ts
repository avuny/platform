import { describe, expect, it } from "vitest";
import { boardManifest } from "./board-manifest";
import {
  captureLocales,
  captureMatrix,
  captureRoute,
  captureThemes,
} from "./capture-matrix";

// Capture contract (issue #65 prep): the native capture leg is
// derived from the board manifest, so a state added to the board
// without its four locale × theme captures — or a capture leg
// dropped for a locale/theme — turns this red. Removing any
// manifest state, locale or theme from the derivation is the
// inversion shown in the PR evidence.
describe("mobile-ui native capture matrix", () => {
  it("photographs every manifest entry state in EN/AR × dark/light", () => {
    const manifestStates = boardManifest.reduce(
      (total, entry) => total + entry.states.length,
      0,
    );
    expect(captureMatrix.length).toBe(
      manifestStates * captureLocales.length * captureThemes.length,
    );
    for (const entry of boardManifest) {
      for (const state of entry.states) {
        const cells = captureMatrix.filter(
          (cell) => cell.entryId === entry.id && cell.state === state,
        );
        expect(
          cells.map((cell) => `${cell.locale}/${cell.theme}`).sort(),
          `${entry.id}/${state}`,
        ).toEqual(["ar/dark", "ar/light", "en/dark", "en/light"]);
      }
    }
  });

  it("gives every cell a unique stable filename and its locale copy", () => {
    const fileNames = captureMatrix.map((cell) => cell.fileName);
    expect(new Set(fileNames).size).toBe(fileNames.length);
    for (const cell of captureMatrix) {
      expect(cell.fileName).toBe(
        `${cell.entryId}--${cell.state}--${cell.locale}--${cell.theme}.png`,
      );
      const entry = boardManifest.find((e) => e.id === cell.entryId);
      expect(cell.copy, cell.fileName).toEqual(entry?.copy[cell.locale]);
      expect(Object.keys(cell.copy).length, cell.fileName).toBeGreaterThan(0);
    }
  });

  it("keeps every filename segment kebab-case and filesystem-safe", () => {
    // Filename/copy audit at dev 5733c5a0 (issue #65 ungated
    // slice): uniqueness + template were guarded, the segment
    // charset was not — a state like "Open Menu" or "a/b" would
    // have produced an ambiguous or path-escaping capture name
    // while every test stayed green. All 368 current filenames
    // already match; a non-kebab id/state turns this red.
    const segment = /^[a-z0-9]+(-[a-z0-9]+)*$/;
    for (const entry of boardManifest) {
      expect(entry.id, entry.id).toMatch(segment);
      for (const state of entry.states) {
        expect(state, `${entry.id}/${state}`).toMatch(segment);
      }
    }
    for (const cell of captureMatrix) {
      expect(cell.fileName, cell.fileName).toMatch(
        /^[a-z0-9-]+--[a-z0-9-]+--(en|ar)--(dark|light)\.png$/,
      );
    }
  });

  it("shows Arabic copy in AR cells, named identical exceptions only", () => {
    // Same audit: copy key parity + non-empty were guarded
    // (board-manifest.test.ts), the script was not — English
    // copy pasted into `ar` would have satisfied the matrix
    // while the capture inspection rule ("arabic-inspected")
    // photographed no Arabic. The only identical EN/AR values
    // are the shortcut glyph and email fixtures, named here;
    // any other AR value without Arabic script turns this red.
    const identicalAllowed = new Set([
      "dropdown-menu.shortcut",
      "input.placeholder",
      "input.value",
      "sign-in.identifier.placeholder",
      "sign-up.email.placeholder",
    ]);
    // External-review cure (PR #201, finding 8091411155): the
    // whole U+0600–U+06FF block also matches Arabic punctuation
    // (e.g. U+061F), so English copy with an Arabic question
    // mark appended passed. Require an Arabic-script *letter*.
    // P2 cure (033 record on merged PR #201): one Arabic letter
    // appended to English copy also passed. Require at least two
    // Arabic-script letters (tatweel U+0640 never counts) and
    // more Arabic than Latin letters, so the photographed copy
    // is Arabic, not English with a garnish. Every current AR
    // value clears this; the named identical exceptions above
    // are the only non-Arabic values allowed.
    const hasArabicLetter = (value: string) => {
      const letters = [...value].filter((ch) => /\p{L}/u.test(ch));
      const arabic = letters.filter(
        (ch) => ch !== "\u0640" && /\p{Script=Arabic}/u.test(ch),
      ).length;
      const latin = letters.filter((ch) =>
        /\p{Script=Latin}/u.test(ch),
      ).length;
      return arabic >= 2 && arabic > latin;
    };
    expect(hasArabicLetter("English؟")).toBe(false);
    expect(hasArabicLetter("١٢٣")).toBe(false);
    expect(hasArabicLetter("العربية")).toBe(true);
    expect(hasArabicLetter("English ـ")).toBe(false);
    expect(hasArabicLetter("English ب")).toBe(false);
    expect(hasArabicLetter("بــ")).toBe(false);
    expect(hasArabicLetter("Save حفظ")).toBe(false);
    for (const entry of boardManifest) {
      for (const [key, value] of Object.entries(entry.copy.ar)) {
        if (identicalAllowed.has(`${entry.id}.${key}`)) {
          expect(value, `${entry.id}.ar.${key}`).toBe(entry.copy.en[key]);
        } else {
          expect(hasArabicLetter(value), `${entry.id}.ar.${key}`).toBe(true);
          expect(value, `${entry.id}.ar.${key}`).not.toBe(
            entry.copy.en[key],
          );
        }
      }
    }
  });

  it("carries direction through: OTP slots ltr in AR, the rest rtl", () => {
    for (const cell of captureMatrix) {
      if (cell.locale === "en") {
        expect(cell.direction, cell.fileName).toBe("ltr");
      } else {
        expect(cell.direction, cell.fileName).toBe(
          cell.entryId === "otp" ? "ltr" : "rtl",
        );
      }
    }
  });

  it("pins the ruled route: emulator/EAS accepted, Expo-web banned", () => {
    // Khaled decision 4 (Fleet Sync #6 delta 141): emulator/EAS
    // native captures accepted; Expo-web substitute still banned.
    expect([...captureRoute.accepted]).toEqual(["emulator", "eas"]);
    expect([...captureRoute.banned]).toEqual(["expo-web"]);
    expect([...captureRoute.inspection]).toEqual([
      "exact-labelled-copy-visible",
      "direction-matches-cell",
      "arabic-inspected",
      "theme-roles-not-values",
    ]);
  });
});
