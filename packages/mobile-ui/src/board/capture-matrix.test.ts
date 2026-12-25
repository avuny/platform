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
