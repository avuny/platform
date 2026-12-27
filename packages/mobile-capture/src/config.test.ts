import { describe, expect, it } from "vitest";
import { CaptureConfigError, parseCaptureConfig, parseCaptureConfigJson } from "./config.js";

const valid = {
  app: "@avuny/example-mobile",
  appDir: "products/example/mobile",
  packageName: "com.example.app",
  apkPath: "products/example/mobile/android/app/build/outputs/apk/release/app-release.apk",
  build: ["pnpm --filter @avuny/example-mobile... build"],
  prebuild: ["pnpm --filter @avuny/example-mobile exec expo prebuild --platform android --no-install"],
  cells: [
    {
      name: "en-light",
      locale: "en",
      scheme: "light",
      flow: "e2e-capture/en-light.yaml",
      expect: ["Sign in"],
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
};

const problemsOf = (value: unknown): readonly string[] => {
  try {
    parseCaptureConfig(value);
  } catch (error) {
    expect(error).toBeInstanceOf(CaptureConfigError);
    return (error as CaptureConfigError).problems;
  }
  throw new Error("expected the config to be rejected");
};

describe("parseCaptureConfig", () => {
  it("accepts a config that covers every locale and scheme", () => {
    const config = parseCaptureConfig(valid);
    expect(config.cells).toHaveLength(4);
    expect(config.packageName).toBe("com.example.app");
    expect(config.seed).toBeUndefined();
  });

  it("defaults the gradle task and keeps an override", () => {
    expect(parseCaptureConfig(valid).gradleTask).toBe("assembleRelease");
    expect(parseCaptureConfig({ ...valid, gradleTask: "assembleProductionRelease" }).gradleTask).toBe(
      "assembleProductionRelease",
    );
  });

  it("rejects a cell that asserts nothing, because its label would be unproven", () => {
    const problems = problemsOf({
      ...valid,
      cells: valid.cells.map((cell, index) =>
        index === 0 ? { ...cell, expect: [] } : cell,
      ),
    });
    expect(problems.some((problem) => problem.startsWith("cells[0].expect:"))).toBe(true);
  });

  it("keeps an optional seed command", () => {
    const config = parseCaptureConfig({ ...valid, seed: "node seed.mjs" });
    expect(config.seed).toBe("node seed.mjs");
  });

  it("rejects a capture list that drops a locale", () => {
    const problems = problemsOf({
      ...valid,
      cells: valid.cells.filter((cell) => cell.locale === "en"),
    });
    expect(problems).toContain("cells: missing the ar/light cell");
    expect(problems).toContain("cells: missing the ar/dark cell");
  });

  it("rejects a capture list that drops a scheme", () => {
    const problems = problemsOf({
      ...valid,
      cells: valid.cells.filter((cell) => cell.scheme === "light"),
    });
    expect(problems).toContain("cells: missing the en/dark cell");
    expect(problems).toContain("cells: missing the ar/dark cell");
  });

  it("rejects duplicate cell names", () => {
    const problems = problemsOf({
      ...valid,
      cells: [...valid.cells.slice(0, 3), { ...valid.cells[0]! }],
    });
    expect(problems.some((problem) => problem.includes("duplicate"))).toBe(true);
  });

  it("rejects a package name that is not an application id", () => {
    const problems = problemsOf({ ...valid, packageName: "example" });
    expect(problems.some((problem) => problem.startsWith("packageName:"))).toBe(true);
  });

  it("rejects paths that escape the repo", () => {
    const problems = problemsOf({
      ...valid,
      appDir: "../elsewhere/mobile",
      apkPath: "/tmp/app-release.apk",
    });
    expect(problems).toContain("appDir: must be repo-relative with no '..'");
    expect(problems).toContain("apkPath: must be repo-relative with no '..'");
  });

  it("rejects an unknown locale and an empty cell list", () => {
    const problems = problemsOf({
      ...valid,
      cells: [
        { name: "fr-light", locale: "fr", scheme: "light", flow: "f.yaml", expect: ["Hi"] },
      ],
    });
    expect(problems).toContain("cells[0].locale: must be one of en, ar");
    expect(problemsOf({ ...valid, cells: [] })).toContain(
      "cells: at least one cell is required",
    );
  });

  it("reports invalid JSON as a config error, not a crash", () => {
    expect(() => parseCaptureConfigJson("{")).toThrow(CaptureConfigError);
  });
});
