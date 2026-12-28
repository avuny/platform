import { describe, expect, it } from "vitest";
import { artifactName, emptyCells, renderIndex } from "./artifacts.js";
import { parseCaptureConfig, type CaptureConfig } from "./config.js";

const config: CaptureConfig = parseCaptureConfig({
  app: "@avuny/example-mobile",
  appDir: "products/example/mobile",
  packageName: "com.example.app",
  apkPath: "products/example/mobile/app-release.apk",
  build: [],
  prebuild: [],
  cells: [
    {
      name: "en-light",
      locale: "en",
      scheme: "light",
      flow: "e2e-capture/en-light.yaml",
      expect: ["Sign in", "Theme: Light"],
    },
    {
      name: "en-dark",
      locale: "en",
      scheme: "dark",
      flow: "e2e-capture/en-dark.yaml",
      expect: ["Sign in"],
    },
    {
      name: "ar-light",
      locale: "ar",
      scheme: "light",
      flow: "e2e-capture/ar-light.yaml",
      expect: ["Sign in"],
    },
    {
      name: "ar-dark",
      locale: "ar",
      scheme: "dark",
      flow: "e2e-capture/ar-dark.yaml",
      expect: ["Sign in"],
    },
  ],
});

const cell = (name: string) => {
  const found = config.cells.find((c) => c.name === name);
  if (!found) throw new Error(`fixture is missing cell ${name}`);
  return found;
};

describe("artifactName", () => {
  it("derives a stable name from the package id", () => {
    expect(artifactName(config)).toBe("mobile-capture-com-example-app");
  });
});

describe("renderIndex", () => {
  it("marks a failed cell and keeps its images out of the capture count", () => {
    // The run exits red on its own, but the artifact is what a reviewer
    // opens later: a failed cell's images must not read as captures.
    const markdown = renderIndex(config, [
      { cell: cell("en-light"), files: ["sign-in.png"] },
      { cell: cell("ar-dark"), files: ["home.png"], failed: true },
    ]);
    expect(markdown).toContain("## ar-dark — ar, dark — **FLOW FAILED**");
    expect(markdown).toContain("[home.png](ar-dark/home.png) — failure evidence");
    expect(markdown).toContain("2 cell(s), 1 screenshot(s). 1 cell(s) failed");
  });

  it("warns in the index when a cold start was not measured", () => {
    // An unmeasured launch must not pass silently: without the number the
    // ceiling is the only guard for that cell.
    const markdown = renderIndex(
      config,
      [{ cell: cell("en-light"), files: ["sign-in.png"] }],
      { unmeasuredColdStart: ["en-light"] },
    );
    expect(markdown).toContain("**Cold start not measured for: en-light.**");
  });

  it("says nothing about cold starts when every launch was measured", () => {
    const markdown = renderIndex(config, [{ cell: cell("en-light"), files: ["sign-in.png"] }]);
    expect(markdown).not.toContain("Cold start not measured");
  });

  it("says nothing about failures when every cell passed", () => {
    const markdown = renderIndex(config, [{ cell: cell("en-light"), files: ["sign-in.png"] }]);
    // The legend explains the marker on every index; no cell may carry it.
    expect(markdown).not.toMatch(/^## .*FLOW FAILED/m);
    expect(markdown).not.toContain("— failure evidence");
  });

  it("names every cell with its locale, scheme, flow and images", () => {
    const markdown = renderIndex(config, [
      { cell: cell("en-light"), files: ["sign-in.png", "notes.txt"] },
      { cell: cell("ar-dark"), files: ["home.png"] },
    ]);
    expect(markdown).toContain("## en-light — en, light");
    expect(markdown).toContain("Flow: `e2e-capture/en-light.yaml`");
    expect(markdown).toContain("- [sign-in.png](en-light/sign-in.png)");
    expect(markdown).toContain("## ar-dark — ar, dark");
    expect(markdown).not.toContain("notes.txt");
    expect(markdown).toContain("2 cell(s), 2 screenshot(s)");
    expect(markdown).toContain("Asserted on the device before capture: `Sign in`, `Theme: Light`");
  });

  it("says so when a cell produced nothing", () => {
    const markdown = renderIndex(config, [
      { cell: cell("en-light"), files: [] },
      { cell: cell("ar-dark"), files: ["home.png"] },
    ]);
    expect(markdown).toContain("_No screenshots produced by this cell._");
  });
});

describe("diagnostics are not captures", () => {
  it("does not count a diagnostic screencap as a capture", () => {
    expect(emptyCells([{ cell: cell("en-light"), files: ["screen.png", "ui.xml"] }])).toEqual([
      "en-light",
    ]);
  });

  it("does not list a diagnostic image in the index as a screenshot", () => {
    const markdown = renderIndex(config, [
      { cell: cell("en-light"), files: ["screen.png", "ui.xml"] },
    ]);
    expect(markdown).toContain("_No screenshots produced by this cell._");
    expect(markdown).not.toContain("screen.png](");
  });
});

describe("emptyCells", () => {
  it("names the cells that produced no screenshot", () => {
    expect(
      emptyCells([
        { cell: cell("en-light"), files: ["sign-in.png"] },
        { cell: cell("ar-dark"), files: [] },
      ]),
    ).toEqual(["ar-dark"]);
  });
});
