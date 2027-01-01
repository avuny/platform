import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boardManifest } from "./board-manifest";

// Story-parity contract (issue #65, story/manifest parity audit at
// dev 5733c5a0): board-manifest coverage and export parity are
// guarded (board-manifest.test.ts, export-parity.test.ts), but
// nothing tied the manifest to the web-ui Storybook board — a
// story could stop rendering a mirrored primitive and no test
// would turn red, so the web board would silently stop
// photographing a state the native board must show. This guard
// closes that leg entry-by-entry:
// - every "primitive" manifest entry is imported by at least one
//   web-ui story;
// - the entries with no web story are exactly the named
//   exceptions below (RNR-internal keeps with no web-ui
//   counterpart, the sign-in block whose web contract lives in
//   books, and otp, whose web counterpart is the input-otp
//   primitive photographed in forms.stories.tsx);
// - web-ui components with no mobile mirror are exactly the
//   named not-mirrored set in MIGRATION.md, so a new web
//   primitive cannot land unclassified (TAKE/FIX/ABANDON/NEW).
const mobileRoot = join(__dirname, "..", "..");
const webRoot = join(mobileRoot, "..", "web-ui");

// External-review cure (PR #200, finding 8091412025): scanning
// raw source let a commented-out `from "../components/<name>"`
// line satisfy parity while the component was no longer shown.
// Strip block and full-line comments, then match real import
// statements only. P2 cure (033 record on merged PR #200): a
// fake import inside a template literal also satisfied parity,
// so template literals are stripped first (story templates are
// simple interpolations, no nested backticks — ui-tokens).
function importsFromSource(src: string): Set<string> {
  const code = src
    .replace(/`(?:\\.|[^`\\])*`/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const imported = new Set<string>();
  for (const m of code.matchAll(
    /^\s*import\s+(?:type\s+)?[\s\S]*?\bfrom\s+"\.\.\/components\/([^"]+)"/gm,
  )) {
    imported.add(m[1]);
  }
  return imported;
}

function storyImports(): Set<string> {
  const imported = new Set<string>();
  for (const file of readdirSync(join(webRoot, "src", "stories"))) {
    if (!file.endsWith(".stories.tsx")) continue;
    const src = readFileSync(join(webRoot, "src", "stories", file), "utf8");
    for (const name of importsFromSource(src)) imported.add(name);
  }
  return imported;
}

const noWebStory: Record<string, string> = {
  icon: "rnr-internal keep, no web-ui counterpart (MIGRATION.md)",
  "native-only-animated-view":
    "rnr-internal keep, no web-ui counterpart (MIGRATION.md)",
  text: "rnr-internal keep, no web-ui counterpart (MIGRATION.md)",
  "sign-in":
    "block mirroring the books web SignInForm contract; no web-ui counterpart (MIGRATION.md)",
  otp: "block; web counterpart is input-otp, photographed in forms.stories.tsx",
  "sign-up":
    "block mirroring the erp/web sign-up flow shape; no web-ui counterpart (MIGRATION.md)",
};

// Web-ui primitives with no RNR equivalent — not mirrored, named
// in MIGRATION.md, ABANDON until a mobile consumer proves need.
const webOnlyNotMirrored = [
  "calendar",
  "combobox",
  "command",
  "direction",
  "field",
  "input-group",
  "input-otp",
  "kbd",
  "native-select",
  "sheet",
  "sidebar",
  "sonner",
  "spinner",
  "table",
];

describe("mobile-ui board manifest vs web-ui story parity", () => {
  it("counts real imports only, never commented-out ones", () => {
    const probe = [
      '// import { Button } from "../components/button"',
      "/*",
      'import { Badge } from "../components/badge"',
      "*/",
      'import { Card } from "../components/card"',
      "import {",
      "  Tabs,",
      '} from "../components/tabs"',
      'const label = "from \\"../components/label\\""',
      "const snippet = `",
      'import { Button } from "../components/button"',
      "`;",
    ].join("\n");
    expect([...importsFromSource(probe)].sort()).toEqual(["card", "tabs"]);
  });

  it("photographs every mirrored primitive on the web board", () => {
    const imported = storyImports();
    for (const entry of boardManifest) {
      if (entry.kind !== "primitive") continue;
      expect(imported.has(entry.id), entry.id).toBe(true);
    }
  });

  it("names exactly the manifest entries with no web story", () => {
    const imported = storyImports();
    const withoutStory = boardManifest
      .map((e) => e.id)
      .filter((id) => !imported.has(id))
      .sort();
    expect(withoutStory).toEqual(Object.keys(noWebStory).sort());
    // The otp exception is only honest while its web counterpart
    // stays photographed.
    expect(imported.has("input-otp")).toBe(true);
  });

  it("classifies every web-ui component as mirrored or named not-mirrored", () => {
    const webComponents = readdirSync(join(webRoot, "src", "components"))
      .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
      .map((f) => f.replace(/\.tsx$/, ""))
      .sort();
    const mirrored = boardManifest
      .filter((e) => e.kind === "primitive")
      .map((e) => e.id);
    expect(webComponents).toEqual(
      [...mirrored, ...webOnlyNotMirrored].sort(),
    );
    // Exact named-list match, not substring presence (033
    // non-blocking note on PR #200): a name appearing anywhere
    // else in MIGRATION.md must not satisfy this leg.
    const migration = readFileSync(join(mobileRoot, "MIGRATION.md"), "utf8");
    const named = migration.match(/silently dropped: `([^`]+)`/s);
    expect(named, "MIGRATION.md not-mirrored list").not.toBeNull();
    expect(named![1].split(/\s+/).filter(Boolean).sort()).toEqual(
      [...webOnlyNotMirrored].sort(),
    );
  });
});
