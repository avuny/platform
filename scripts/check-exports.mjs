#!/usr/bin/env node
// After `pnpm build`, every concrete (non-wildcard) exports target in every
// workspace package.json must exist on disk. A green build that emits no
// dist file for a declared export is a false green (#160 slice A).
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
const root = process.cwd();
const skip = new Set(["node_modules", ".git", ".turbo", "dist"]);
const pkgs = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) {
  if (skip.has(e.name)) continue;
  const p = join(d, e.name);
  if (e.isDirectory()) walk(p); else if (e.name === "package.json") pkgs.push(p);
}})(root);
const errors = []; let checked = 0;
function targets(v, out) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => targets(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => targets(x, out));
}
for (const f of pkgs) {
  const pkg = JSON.parse(readFileSync(f, "utf8"));
  if (!pkg.exports) continue;
  const list = []; targets(pkg.exports, list);
  for (const t of [...new Set(list)]) {
    if (t.includes("*") || !t.startsWith("./")) continue;
    checked++;
    if (!existsSync(join(dirname(f), t)))
      errors.push(`${relative(root, f)} (${pkg.name}): exports target missing after build: ${t}`);
  }
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`check-exports OK (${checked} concrete exports targets exist)`);
