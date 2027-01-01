// The shell half of the harness has one rule that matters more than any
// other: a cell may only be credited with screenshots that THIS invocation
// produced. Maestro writes captures into its own test directory, and a cell
// whose flow died before Maestro created one must not inherit the previous
// cell's images. These tests run the real shell function against a fake
// Maestro tree.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { emptyCells } from "./artifacts.js";
import { parseCaptureConfig } from "./config.js";

const lib = fileURLToPath(new URL("../scripts/lib/collect-screenshots.sh", import.meta.url));

const config = parseCaptureConfig({
  app: "@avuny/example-mobile",
  appDir: "products/example/mobile",
  packageName: "com.example.app",
  apkPath: "products/example/mobile/app.apk",
  build: [],
  prebuild: [],
  cells: [
    { name: "en-light", locale: "en", scheme: "light", flow: "a.yaml", expect: ["Sign in"] },
    { name: "en-dark", locale: "en", scheme: "dark", flow: "b.yaml", expect: ["Sign in"] },
    { name: "ar-light", locale: "ar", scheme: "light", flow: "c.yaml", expect: ["Sign in"] },
    { name: "ar-dark", locale: "ar", scheme: "dark", flow: "d.yaml", expect: ["Sign in"] },
  ],
});

const cell = (name: string) => {
  const found = config.cells.find((entry) => entry.name === name);
  if (!found) throw new Error(`missing ${name}`);
  return found;
};

const shell = (script: string): number => {
  try {
    execFileSync("bash", ["-c", `set -euo pipefail\n. "${lib}"\n${script}`], { stdio: "pipe" });
    return 0;
  } catch (error) {
    return (error as { status?: number }).status ?? 1;
  }
};

const workspace = (): { root: string; cellDir: string } => {
  const base = mkdtempSync(join(tmpdir(), "capture-"));
  const root = join(base, "maestro-tests");
  const cellDir = join(base, "cell");
  mkdirSync(root, { recursive: true });
  mkdirSync(cellDir, { recursive: true });
  return { root, cellDir };
};

const seedRun = (root: string, stamp: string, shot: string): string => {
  const dir = join(root, stamp, "flow", "takeScreenshot");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, shot), "png");
  return `${join(root, stamp)}/`;
};

describe("copy_cell_screenshots", () => {
  it("collects the captures of the directory this invocation created", () => {
    const { root, cellDir } = workspace();
    seedRun(root, "2026-01-01_000000", "shot.png");
    expect(shell(`copy_cell_screenshots "${root}" "" "${cellDir}"`)).toBe(0);
    expect(readdirSync(cellDir)).toEqual(["shot.png"]);
  });

  it("refuses the previous cell's captures when this one created nothing", () => {
    const { root, cellDir } = workspace();
    const previous = seedRun(root, "2026-01-01_000000", "cell-a.png");
    // Maestro died before creating a directory for the second cell, so the
    // newest directory is still the first cell's.
    expect(shell(`copy_cell_screenshots "${root}" "${previous}" "${cellDir}"`)).toBe(1);
    expect(readdirSync(cellDir)).toEqual([]);
    expect(emptyCells([{ cell: cell("en-dark"), files: readdirSync(cellDir) }])).toEqual([
      "en-dark",
    ]);
  });

  it("reports an empty root as nothing collected", () => {
    const { root, cellDir } = workspace();
    expect(shell(`copy_cell_screenshots "${root}" "" "${cellDir}"`)).toBe(1);
    expect(readdirSync(cellDir)).toEqual([]);
  });

  it("collects only the newest directory when two runs exist", () => {
    const { root, cellDir } = workspace();
    const older = seedRun(root, "2026-01-01_000000", "cell-a.png");
    const newer = seedRun(root, "2026-01-01_000100", "cell-b.png");
    // make the ordering explicit rather than depending on creation time
    utimesSync(older, new Date(1_000_000), new Date(1_000_000));
    utimesSync(newer, new Date(2_000_000), new Date(2_000_000));
    expect(shell(`copy_cell_screenshots "${root}" "${older}" "${cellDir}"`)).toBe(0);
    expect(readdirSync(cellDir)).toEqual(["cell-b.png"]);
  });
});
