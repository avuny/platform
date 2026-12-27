import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boardManifest } from "./board-manifest";

// Mobile board coverage (issue #65, delta-197 slice): the
// web-rendered Storybook board must photograph every manifest
// entry, so a story dropping a primitive turns this red instead
// of silently shrinking the board. Import matching strips
// comments and template literals first (same cure as
// story-parity.test.ts) so a commented-out import cannot pass.
const mobileRoot = join(__dirname, "..", "..");

function storyImports(): Set<string> {
  const imported = new Set<string>();
  const storiesDir = join(mobileRoot, "src", "stories");
  for (const file of readdirSync(storiesDir)) {
    if (!file.endsWith(".stories.tsx")) continue;
    const code = readFileSync(join(storiesDir, file), "utf8")
      .replace(/`(?:\\.|[^`\\])*`/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    for (const m of code.matchAll(
      /^\s*import\s+(?:type\s+)?[\s\S]*?\bfrom\s+"\.\.\/(?:components|blocks)\/([^"]+)"/gm,
    )) {
      imported.add(m[1]);
    }
  }
  return imported;
}

describe("mobile storybook board coverage", () => {
  it("has a .storybook config globbing src/stories", () => {
    const main = readFileSync(
      join(mobileRoot, ".storybook", "main.ts"),
      "utf8",
    );
    expect(main).toContain("../src/stories/**/*.stories.@(ts|tsx)");
    expect(existsSync(join(mobileRoot, ".storybook", "preview.tsx"))).toBe(
      true,
    );
  });

  it("imports every board-manifest entry from a story", () => {
    const imported = storyImports();
    const missing = boardManifest
      .map((entry) => entry.id)
      .filter((id) => !imported.has(id));
    expect(missing).toEqual([]);
    expect(boardManifest).toHaveLength(24);
  });
});
