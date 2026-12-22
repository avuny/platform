#!/usr/bin/env node
// Regenerates docs/decisions/INDEX.md from D-*.md files (sorted by
// number, title from each file's H1). --check exits non-zero when stale;
// guidance-check runs the same comparison so staleness fails CI.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function renderDecisionsIndex(root) {
  const dir = join(root, "docs/decisions");
  const files = readdirSync(dir)
    .filter((name) => /^D-\d+-.+\.md$/.test(name))
    .sort();
  const lines = files.map((name) => {
    const heading = readFileSync(join(dir, name), "utf8").match(/^#\s+(.+)$/m);
    if (!heading) throw new Error(`docs/decisions/${name}: missing H1 title`);
    return `- [${heading[1].trim()}](${name})`;
  });
  return `# Decisions index\n\nGenerated — do not hand-edit.\n\n${lines.join("\n")}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const indexPath = join(root, "docs/decisions/INDEX.md");
  const rendered = renderDecisionsIndex(root);
  if (process.argv.includes("--check")) {
    if (readFileSync(indexPath, "utf8") !== rendered) {
      console.error(
        "docs/decisions/INDEX.md is stale — run `pnpm decisions-index`",
      );
      process.exit(1);
    }
    console.log("decisions-index OK");
  } else {
    writeFileSync(indexPath, rendered);
    console.log("docs/decisions/INDEX.md regenerated");
  }
}
