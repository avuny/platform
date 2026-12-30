#!/usr/bin/env node
// Placeholder guard (#160 slice A, extended #84 acceptance item 6): a
// lint/typecheck/test/build script that only prints "placeholder" (or
// no-ops) must be explicitly allowlisted with a reason, so a new
// false-green script cannot land silently. Allowlisted entries are empty
// scaffolds with no source to check yet; when a package gains source, its
// real scripts replace the placeholder and the allowlist entry must be
// removed (stale entries fail too). Allowlisted debt is printed by name,
// never just counted. Two gaps closed by #84: an unlabelled no-op
// (echo/printf/true/exit 0/node -e console.log, chained or not) fails even
// for an allowlisted package — it reads as proof and proves nothing, the
// label is what makes a placeholder honest — and a non-fixture package
// with no test script at all fails, instead of being silently absent from
// the root test run.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
const root = process.cwd();
const ALLOW = {
  "@avuny/lint-config": "config-only package; real test script runs boundaries.test.mjs",
  "@avuny/sync": "empty scaffold, no source yet",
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
const NOOP_SEGMENT = /^(echo\b.*|printf\b.*|true|:|exit\s+0|node\s+-e\s+["']console\.log\(.*\)["'])$/;
const isNoop = (v) => {
  const segments = v.split(/&&|\|\||;/).map((s) => s.trim()).filter(Boolean);
  return segments.length > 0 && segments.every((s) => NOOP_SEGMENT.test(s));
};
for (const f of pkgs) {
  const pkg = JSON.parse(readFileSync(f, "utf8"));
  const rel = relative(root, f);
  if (!pkg.scripts?.test && !rel.startsWith("scripts/fixtures/"))
    errors.push(`${rel} (${pkg.name}): no test script — silently absent from the root test run; add a real test script or a labelled placeholder with an allowlist entry`);
  for (const k of ["build", "lint", "typecheck", "test"]) {
    const v = pkg.scripts?.[k];
    if (!v || !isNoop(v)) continue;
    if (!/placeholder/.test(v))
      errors.push(`${rel} (${pkg.name}): unlabelled no-op ${k} script reads as proof and proves nothing: ${v}`);
    else if (ALLOW[pkg.name]) seen.add(pkg.name);
    else errors.push(`${rel} (${pkg.name}): placeholder ${k} script not allowlisted: ${v}`);
  }
}
for (const name of Object.keys(ALLOW))
  if (!seen.has(name)) errors.push(`stale allowlist entry ${name}: no placeholder script found, remove it`);
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
for (const name of [...seen].sort())
  console.log(`allowlisted-placeholder: ${name} — ${ALLOW[name]}`);
console.log(`check-placeholders OK (${seen.size} allowlisted scaffold packages, no new placeholders)`);
