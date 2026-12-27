import { describe, expect, it } from "vitest";
import { parseCaptureConfig } from "./config.js";
import { assertedStrings, flowProblems } from "./flows.js";

const config = parseCaptureConfig({
  app: "@avuny/example-mobile",
  appDir: "products/example/mobile",
  packageName: "com.example.app",
  apkPath: "products/example/mobile/app.apk",
  build: [],
  prebuild: [],
  cells: [
    { name: "en-light", locale: "en", scheme: "light", flow: "a.yaml", expect: ["Sign in"] },
    { name: "en-dark", locale: "en", scheme: "dark", flow: "b.yaml", expect: ["Theme: Dark"] },
    { name: "ar-light", locale: "ar", scheme: "light", flow: "c.yaml", expect: ["Sign in"] },
    { name: "ar-dark", locale: "ar", scheme: "dark", flow: "d.yaml", expect: ["Sign in"] },
  ],
});

const cell = (name: string) => {
  const found = config.cells.find((entry) => entry.name === name);
  if (!found) throw new Error(`missing ${name}`);
  return found;
};

describe("assertedStrings", () => {
  it("reads the inline and the block form", () => {
    const flow = [
      "appId: com.example.app",
      "---",
      '- launchApp: { clearState: true }',
      '- assertVisible: "Sign in"',
      "- assertVisible:",
      '    text: "Theme: Dark"',
      '- takeScreenshot: shot',
    ].join("\n");
    expect(assertedStrings(flow)).toHaveLength(2);
    expect(assertedStrings(flow)[1]).toContain("Theme: Dark");
  });
});

describe("flowProblems", () => {
  it("passes when the flow asserts what the cell claims", () => {
    const flow = '---\n- assertVisible: "Theme: Dark"\n- takeScreenshot: x\n';
    expect(flowProblems(cell("en-dark"), flow)).toEqual([]);
  });

  it("fails a cell whose flow never asserts its claim", () => {
    const flow = '---\n- assertVisible: "Sign in"\n- takeScreenshot: x\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('never asserts "Theme: Dark"');
    expect(problems[0]).toContain("unproven");
  });

  it("does not accept the string appearing in a comment or a tap", () => {
    const flow = '---\n# Theme: Dark is what we want\n- tapOn: "Theme: Dark"\n- takeScreenshot: x\n';
    expect(flowProblems(cell("en-dark"), flow)).toHaveLength(1);
  });
});
