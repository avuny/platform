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
// the root test run. A blank/whitespace-only script is an unlabelled
// no-op too. Named limit (gate 011 on #380): only the shapes above are
// recognised — `node -e "process.exit(0)"`, `sh -c 'exit 0'`, and
// `console.log(<expression>)` (print-only literals only are recognised,
// so an expression argument is treated as real code) all pass. This is a
// guard against false-green scripts, not a shell/JavaScript analyser.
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
// Print-only console.log: a literal argument (or none) proves nothing; an
// expression argument may run real code, so it is not a recognised no-op.
const PRINT_ONLY =
  String.raw`(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|` + "`(?:[^`\\\\$]|\\\\.)*`" +
  String.raw`|-?\d+(?:\.\d+)?|true|false|null|undefined)?`;
const NOOP_SEGMENT = new RegExp(
  String.raw`^(echo\b.*|printf\b.*|true|:|exit\s+0|node\s+-e\s+(["'])console\.log\(\s*${PRINT_ONLY}\s*\)\2)$`,
);
// Split on &&, || and ; only outside quotes, so printed text such as
// `echo "placeholder; done"` stays one segment (CodeRabbit on #380).
const splitSegments = (v) => {
  const segments = [];
  let current = "";
  let quote = null;
  for (let i = 0; i < v.length; i += 1) {
    const ch = v[i];
    if (quote) {
      current += ch;
      if (ch === "\\" && quote === '"' && i + 1 < v.length) current += v[++i];
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "\\" && i + 1 < v.length) {
      current += ch + v[++i];
    } else if (ch === ";" || v.startsWith("&&", i) || v.startsWith("||", i)) {
      segments.push(current);
      current = "";
      if (ch !== ";") i += 1;
    } else current += ch;
  }
  segments.push(current);
  return segments.map((s) => s.trim()).filter(Boolean);
};
const isNoop = (v) => {
  const segments = splitSegments(v);
  return segments.length > 0 && segments.every((s) => NOOP_SEGMENT.test(s));
};
for (const f of pkgs) {
  const pkg = JSON.parse(readFileSync(f, "utf8"));
  const rel = relative(root, f);
  if (!pkg.scripts?.test && !rel.startsWith("scripts/fixtures/"))
    errors.push(`${rel} (${pkg.name}): no test script — silently absent from the root test run; add a real test script or a labelled placeholder with an allowlist entry`);
  for (const k of ["build", "lint", "typecheck", "test"]) {
    const v = pkg.scripts?.[k];
    if (v == null) continue;
    if (!v.trim()) {
      // An empty test script outside fixtures already reported as missing.
      if (!(k === "test" && v === "" && !rel.startsWith("scripts/fixtures/")))
        errors.push(`${rel} (${pkg.name}): blank ${k} script runs nothing and reads as proof: ${JSON.stringify(v)}`);
      continue;
    }
    if (!isNoop(v)) continue;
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
