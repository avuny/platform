#!/usr/bin/env node
// AA + parity proof for a consuming app theme, in the one-file shape
// apps author (both schemes in one global.css). Usage:
//   pnpm --filter @avuny/ui-tokens build
//   node packages/ui-tokens/scripts/check-aa.mjs <global.css>
// Legacy two-file shape still works: <light.css> <dark.css>.
// Exits 1 naming every missing/unknown role and sub-AA pair per scheme.
import { readFileSync } from "node:fs";
import { checkAaSchemes, checkSchemeParity } from "../dist/index.js";

const [firstPath, secondPath] = process.argv.slice(2);
if (!firstPath) {
  console.error("usage: check-aa.mjs <global.css> [dark.css]");
  process.exit(2);
}
const theme = secondPath
  ? {
      light: readFileSync(firstPath, "utf8"),
      dark: readFileSync(secondPath, "utf8"),
    }
  : readFileSync(firstPath, "utf8");

let failed = false;
const parity = checkSchemeParity(theme);
const aa = checkAaSchemes(theme);
for (const scheme of ["light", "dark"]) {
  for (const role of parity[scheme].missing) {
    console.error(`${scheme}: missing role --${role}`);
    failed = true;
  }
  for (const role of parity[scheme].extra) {
    console.error(`${scheme}: unknown role --${role}`);
    failed = true;
  }
  for (const f of aa[scheme]) {
    console.error(
      `${scheme}: AA fail ${f.pair[0]} on ${f.pair[1]} = ${f.ratio.toFixed(2)}:1 (< 4.5)`,
    );
    failed = true;
  }
}
if (failed) process.exit(1);
console.log("ui-tokens parity + AA OK (light and dark)");
