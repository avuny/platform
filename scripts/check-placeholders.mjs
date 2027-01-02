#!/usr/bin/env node
// Placeholder guard (#160 slice A): a lint/typecheck/test/build script that
// only prints "placeholder" (or no-ops) must be explicitly allowlisted with
// a reason, so a new false-green script cannot land silently. Allowlisted
// entries are empty scaffolds with no source to check yet; when a package
// gains source, its real scripts replace the placeholder and the allowlist
// entry must be removed (stale entries fail too).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
const root = process.cwd();
const ALLOW = {
  "@avuny/lint-config": "config-only package; real test script runs boundaries.test.mjs",
  "@avuny/sync": "empty scaffold, no source yet",
  "@avuny/tenant": "docs-only scaffold, spec/plan/progress in docs/, no source yet (Gate G0)",
  "@avuny/sync-contracts": "docs-only scaffold, spec/plan/progress in docs/, no source yet",
  "@avuny/sync-client": "docs-only scaffold, spec/plan/progress in docs/, no source yet",
  "@avuny/sync-server": "docs-only scaffold, spec/plan/progress in docs/, no source yet",
  "@avuny/tsconfig": "config-only package, no source to check",
  "@avuny/erp-admin": "empty scaffold, gated on #36/decision 4",
  "@avuny/workout-admin": "empty scaffold, no source yet",
  "@avuny/workout-api": "empty scaffold, no source yet",
  "@avuny/workout-mobile": "empty scaffold, no source yet",
  "@avuny/workout-contracts": "empty scaffold, no source yet",
  "@avuny/workout-db": "empty scaffold, no source yet",
  "@avuny/workout-domain": "empty scaffold, no source yet",
  "@avuny/workout-web": "empty scaffold, no source yet",
};
const skip = new Set(["node_modules", ".git", ".turbo", "dist"]);
const pkgs = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) {
  if (skip.has(e.name)) continue;
  const p = join(d, e.name);
  if (e.isDirectory()) walk(p); else if (e.name === "package.json") pkgs.push(p);
}})(root);
const errors = []; const seen = new Set();
const isPlaceholder = (v) => /placeholder/.test(v) || /^(true|:|exit 0|echo\b.*)$/.test(v.trim());
for (const f of pkgs) {
  const pkg = JSON.parse(readFileSync(f, "utf8"));
  for (const k of ["build", "lint", "typecheck", "test"]) {
    const v = pkg.scripts?.[k];
    if (v && isPlaceholder(v)) {
      if (ALLOW[pkg.name]) seen.add(pkg.name);
      else errors.push(`${relative(root, f)} (${pkg.name}): placeholder ${k} script not allowlisted: ${v}`);
    }
  }
}
for (const name of Object.keys(ALLOW))
  if (!seen.has(name)) errors.push(`stale allowlist entry ${name}: no placeholder script found, remove it`);
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`check-placeholders OK (${seen.size} allowlisted scaffold packages, no new placeholders)`);
