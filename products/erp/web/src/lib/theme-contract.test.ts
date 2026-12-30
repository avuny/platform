import { readFileSync } from "node:fs";

import { checkAaSchemes, checkSchemeParity } from "@avuny/ui-tokens";
import { describe, expect, it } from "vitest";

// App-shell theme proof (#101, auth/app-shell reprioritisation
// 8197978539): the values this host actually ships in global.css,
// both schemes, against the ui-tokens role contract. Fixtures in
// packages/ui-tokens prove the checker; this proves the shell.
// Light success (4.44:1) and sidebar-primary (3.60:1) failed AA
// before this test existed; the cured values are in global.css.
const globalCss = readFileSync(
  new URL("../global.css", import.meta.url),
  "utf8",
);

describe("erp/web app-shell theme contract", () => {
  it("declares every ui-tokens role in light and dark, no unknown roles", () => {
    expect(checkSchemeParity(globalCss)).toEqual({
      light: { missing: [], extra: [] },
      dark: { missing: [], extra: [] },
    });
  });

  it("passes AA contrast on every text pair in both schemes", () => {
    expect(checkAaSchemes(globalCss)).toEqual({ light: [], dark: [] });
  });
});
