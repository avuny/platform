#!/usr/bin/env node
// AA + parity proof for a consuming app theme. Usage:
//   pnpm --filter @avuny/ui-tokens build
//   node packages/ui-tokens/scripts/check-aa.mjs <light.css> <dark.css>
// Exits 1 naming every missing role and sub-AA pair per scheme.
import { readFileSync } from "node:fs";
import { checkAa, checkParity } from "../dist/index.js";

const [lightPath, darkPath] = process.argv.slice(2);
if (!lightPath || !darkPath) {
  console.error("usage: check-aa.mjs <light.css> <dark.css>");
  process.exit(2);
}
let failed = false;
for (const [scheme, path] of [["light", lightPath], ["dark", darkPath]]) {
  const css = readFileSync(path, "utf8");
  const parity = checkParity(css);
  for (const role of parity.missing) {
    console.error(`${scheme}: missing role --${role}`); failed = true;
  }
  for (const role of parity.extra) {
    console.error(`${scheme}: unknown role --${role}`); failed = true;
  }
  for (const f of checkAa(css)) {
    console.error(`${scheme}: AA fail ${f.pair[0]} on ${f.pair[1]} = ${f.ratio.toFixed(2)}:1 (< 4.5)`);
    failed = true;
  }
}
if (failed) process.exit(1);
console.log("ui-tokens parity + AA OK (light and dark)");
