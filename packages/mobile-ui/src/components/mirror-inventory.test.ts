import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Mirror contract (issue #35): mobile-ui carries the books-used web-ui
// primitives that have a React Native Reusables (Uniwind) equivalent,
// same kebab-case names. `text`, `icon` and `native-only-animated-view`
// are RNR-internal keeps (no web-ui counterpart), named in MIGRATION.md.
// Web-only primitives with no RNR equivalent are named there too, not
// silently dropped.
const mirrored = [
  "alert", "alert-dialog", "avatar", "badge", "button", "card",
  "checkbox", "dialog", "dropdown-menu", "input", "label", "popover",
  "select", "separator", "skeleton", "switch", "tabs", "textarea",
  "tooltip",
];
const rnrInternal = ["icon", "native-only-animated-view", "text"];

describe("mobile-ui mirror inventory", () => {
  it("carries exactly the mirrored + RNR-internal components", () => {
    const files = readdirSync(join(__dirname))
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => f.replace(/\.tsx$/, ""))
      .sort();
    expect(files).toEqual([...mirrored, ...rnrInternal].sort());
  });

  it("uses Uniwind only: no NativeWind imports or cssInterop", () => {
    for (const name of [...mirrored, ...rnrInternal]) {
      const src = readFileSync(join(__dirname, `${name}.tsx`), "utf8");
      expect(src, name).not.toMatch(/nativewind|cssInterop/);
      expect(src, name).not.toMatch(/@\/registry/);
    }
  });
});
