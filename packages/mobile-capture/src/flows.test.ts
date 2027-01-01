import { describe, expect, it } from "vitest";
import { parseCaptureConfig } from "./config.js";
import { assertions, flowProblems } from "./flows.js";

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

describe("assertions", () => {
  it("reads the inline and the block form, with line numbers", () => {
    const flow = [
      "appId: com.example.app",
      "---",
      "- launchApp: { clearState: true }",
      '- assertVisible: "Sign in"',
      "- assertVisible:",
      '    text: "Theme: Dark"',
      "- takeScreenshot: shot",
    ].join("\n");
    const found = assertions(flow);
    expect(found).toHaveLength(2);
    expect(found[0]?.line).toBe(4);
    expect(found[1]?.text).toContain("Theme: Dark");
  });

  it("does not treat a commented-out line inside a block as the assertion", () => {
    const flow = ["---", "- assertVisible:", '    # text: "Theme: Dark"', "    timeout: 5000"].join(
      "\n",
    );
    expect(assertions(flow)[0]?.text ?? "").not.toContain("Theme: Dark");
  });
});

describe("flowProblems", () => {
  it("passes when the assertion precedes the screenshot", () => {
    const flow = '---\n- assertVisible: "Theme: Dark"\n- takeScreenshot: x\n';
    expect(flowProblems(cell("en-dark"), flow)).toEqual([]);
  });

  it("fails a cell whose flow never asserts its claim", () => {
    const flow = '---\n- assertVisible: "Sign in"\n- takeScreenshot: x\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('never asserts "Theme: Dark"');
  });

  it("fails an assertion that runs after the screenshot, naming both lines", () => {
    const flow = '---\n- takeScreenshot: x\n- assertVisible: "Theme: Dark"\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("at line 3");
    expect(problems[0]).toContain("takeScreenshot at line 2");
  });

  it("does not accept the string appearing in a comment or a tap", () => {
    const flow = '---\n# Theme: Dark is what we want\n- tapOn: "Theme: Dark"\n- takeScreenshot: x\n';
    expect(flowProblems(cell("en-dark"), flow)).toHaveLength(1);
  });

  it("rejects a flow that hides its assertions in a subflow", () => {
    const flow =
      '---\n- runFlow: shared/theme.yaml\n- assertVisible: "Theme: Dark"\n- takeScreenshot: x\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("runFlow at line 2");
    expect(problems[0]).toContain("self-contained");
  });

  it("rejects an optional assertion, which Maestro continues past", () => {
    const flow =
      '---\n- assertVisible: "Theme: Dark"\n- assertVisible:\n    text: "Sign in"\n    optional: true\n- takeScreenshot: x\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("optional at line 5");
    expect(problems[0]).toContain("proves nothing");
  });

  it("rejects an inline optional assertion", () => {
    const flow = '---\n- assertVisible: { text: "Theme: Dark", optional: true }\n- takeScreenshot: x\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems.some((problem) => problem.includes("optional at line 2"))).toBe(true);
  });

  it("rejects every YAML spelling of an optional assertion, not just `true`", () => {
    // YAML boolean true has many spellings, and an alias/tag can carry it
    // without the word appearing at all; the key itself is what is rejected.
    const variants = [
      "optional: TRUE",
      "optional: True",
      "optional: !!bool true",
      "optional: *anchored-true",
      "optional: &flag true",
      '"optional": true',
      "'optional': TRUE",
      "optional : true",
      "optional: false",
    ];
    for (const variant of variants) {
      const flow = `---\n- assertVisible:\n    text: "Theme: Dark"\n    ${variant}\n- takeScreenshot: x\n`;
      const problems = flowProblems(cell("en-dark"), flow);
      expect(
        problems.some((problem) => problem.includes("optional at line 4")),
        variant,
      ).toBe(true);
    }
    const inline =
      '---\n- assertVisible: { text: "Theme: Dark", optional: TRUE }\n- takeScreenshot: x\n';
    expect(
      flowProblems(cell("en-dark"), inline).some((problem) =>
        problem.includes("optional at line 2"),
      ),
    ).toBe(true);
  });

  it("does not mistake UI copy for a modifier", () => {
    const flow = '---\n- assertVisible: "When: 10:00"\n- takeScreenshot: x\n';
    expect(flowProblems(cell("en-dark"), flow)).toHaveLength(1); // missing Theme: Dark, not a modifier
    expect(flowProblems(cell("en-dark"), flow)[0]).toContain("never asserts");
    const ok = '---\n- assertVisible: "Theme: Dark"\n- assertVisible: "Optional: notes"\n- takeScreenshot: x\n';
    expect(flowProblems(cell("en-dark"), ok)).toEqual([]);
  });

  it("rejects a conditional assertion", () => {
    const flow =
      '---\n- assertVisible:\n    text: "Theme: Dark"\n    when: ${darkMode}\n- takeScreenshot: x\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems.some((problem) => problem.includes("`when` at line 4"))).toBe(true);
  });

  it("tells the author to inline the steps instead of runFlow", () => {
    const flow = '---\n- runFlow: shared/theme.yaml\n- assertVisible: "Theme: Dark"\n- takeScreenshot: x\n';
    expect(flowProblems(cell("en-dark"), flow)[0]).toContain("inline the steps instead");
  });

  it("rejects repeat/while, whose nested assertions may never run", () => {
    const flow =
      '---\n- repeat:\n    times: 2\n    commands:\n      - assertVisible: "Theme: Dark"\n- takeScreenshot: x\n';
    const problems = flowProblems(cell("en-dark"), flow);
    expect(problems.some((problem) => problem.includes("repeat at line 2"))).toBe(true);
    const whileFlow =
      '---\n- assertVisible: "Theme: Dark"\n- while:\n    visible: "x"\n- takeScreenshot: x\n';
    expect(
      flowProblems(cell("en-dark"), whileFlow).some((problem) =>
        problem.includes("while at line 3"),
      ),
    ).toBe(true);
  });

  it("rejects a flow with no screenshot at all", () => {
    const problems = flowProblems(cell("en-dark"), '---\n- assertVisible: "Theme: Dark"\n');
    expect(problems.some((problem) => problem.includes("no takeScreenshot step"))).toBe(true);
  });
});
