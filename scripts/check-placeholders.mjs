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
// no-op too. Shell shapes that can skip or mask real work fail closed
// (gate 035 on #380): an unquoted `||` (a no-op can short-circuit the
// runner, or mask its failure), a background `&`, and a trailing no-op
// after `;`/newline (which replaces the runner's exit status) are all
// rejected; unquoted newlines split segments and an unquoted `#`
// comment is stripped before classification, so neither hides a no-op.
// Second gate round on #380 closed five more false-greens: a
// comment-only script (no segments left) is an unlabelled no-op, a
// non-final `exit 0`/`exit` (which skips everything after it) fails,
// the whole status-discarding suffix after `;`/newline must not be
// all no-ops (`vitest run; echo a && echo b`), a no-op with a
// redirection (`true >/dev/null`) is still a no-op, and a pipe
// (`vitest run | true`, status is the last command's) plus unquoted
// subshell/command substitution fail closed outside the supported
// grammar. A redirection `&` (`2>&1`, `>&2`, `&>file`) is not
// backgrounding and stays allowed.
// Named limit (gate 011 on #380): only the shapes above are
// recognised — `node -e "process.exit(0)"`, `sh -c 'exit 0'`,
// `console.log(<expression>)` (print-only literals only are recognised,
// so an expression argument is treated as real code), and trivially
// succeeding real commands (`test 1 = 1`, `sleep 0`, `pwd`) all pass.
// This is a guard against false-green scripts, not a shell/JavaScript
// analyser.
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
  String.raw`(?:\\?'(?:[^'\\]|\\.)*\\?'|\\?"(?:[^"\\]|\\.)*\\?"|` +
  "`(?:[^`\\\\$]|\\\\.)*`" +
  String.raw`|-?\d+(?:\.\d+)?|true|false|null|undefined)?`;
// Simple redirections trailing a no-op (`true >/dev/null`,
// `exit 0 2>&1`, `true &>file`) do not make it real work.
const REDIRECT = String.raw`(?:\s+(?:\d*>>?|&>>?|<<<?)\s*(?:&\d+|\S+))*`;
const EXIT_SEGMENT = new RegExp(
  String.raw`^(?:exit(?:\s+0)?|return\s+0)${REDIRECT}$`,
);
const NOOP_SEGMENT = new RegExp(
  String.raw`^(?:(?:command|builtin|exec)\s+)?(?:echo\b.*|printf\b.*|(?:true|false)\b.*|:(?:\s.*)?|!\s+false\b.*|(?:exit(?:\s+0)?|return\s+0)${REDIRECT}|node\s+-e\s+(["'])console\.log\(\s*${PRINT_ONLY}\s*\)\s*;?\1)$`,
);
// Split on &&, ||, ;, & and newlines only outside quotes, keeping the
// operator before each segment, so printed text such as
// `echo "placeholder; done"` stays one segment (CodeRabbit on #380).
// An unquoted `#` at a word boundary starts a shell comment: the rest
// of the line is dropped, so `true # comment` classifies as `true`.
const splitSegments = (v) => {
  const parts = [];
  let current = "";
  let operator = null;
  let quote = null;
  const push = () => {
    const text = current.trim();
    if (text) parts.push({ operator, text });
    current = "";
  };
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
    } else if (ch === "#" && (i === 0 || /\s/.test(v[i - 1]))) {
      while (i < v.length && v[i] !== "\n") i += 1;
      i -= 1;
    } else if (ch === "&" && (v[i - 1] === ">" || v[i + 1] === ">")) {
      current += ch; // redirection (`2>&1`, `>&2`, `&>file`), not background
    } else if (ch === ";" || ch === "\n" || v.startsWith("&&", i) ||
               v.startsWith("||", i) || ch === "&" || ch === "|") {
      push();
      operator = v.startsWith("&&", i) ? "&&"
        : v.startsWith("||", i) ? "||"
        : ch === "&" ? "&" : ch === "|" ? "|" : ";";
      if (operator === "&&" || operator === "||") i += 1;
    } else current += ch;
  }
  push();
  return parts;
};
const isNoop = (parts) =>
  parts.length > 0 && parts.every((p) => NOOP_SEGMENT.test(p.text));
// Unquoted subshell / command substitution is outside the supported
// grammar and fails closed: `(true)`, `$(true)` and backticks can hide
// a no-op from segment classification. Quoted parentheses (the usual
// `node -e "console.log('...')"` placeholder) are unaffected.
const hasUnquotedSubshell = (v) => {
  let quote = null;
  for (let i = 0; i < v.length; i += 1) {
    const ch = v[i];
    if (quote) {
      if (ch === "\\" && quote === '"') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "\\") i += 1;
    else if (ch === "#" && (i === 0 || /\s/.test(v[i - 1]))) {
      while (i < v.length && v[i] !== "\n") i += 1;
    } else if (ch === "(" || ch === "`") return true;
  }
  return false;
};
// Shapes that can skip or mask a real runner, whatever else the script
// contains: `||` short-circuits/masks, `&` backgrounds, `|` hands the
// exit status to the last pipeline command, a non-final `exit 0`
// skips everything after it, and an all-no-op suffix after
// `;`/newline replaces the runner's exit status. A no-op after `&&`
// is safe: it only runs when the runner already succeeded.
const maskingShape = (v, parts) => {
  if (hasUnquotedSubshell(v))
    return "unquoted subshell/command substitution is outside the supported grammar";
  if (parts.some((p) => p.operator === "||")) return "|| can skip or mask the real command";
  if (parts.some((p) => p.operator === "&")) return "& backgrounds the real command";
  if (parts.some((p) => p.operator === "|"))
    return "| hands the exit status to the last pipeline command";
  if (parts.slice(0, -1).some((p) => EXIT_SEGMENT.test(p.text)))
    return "a non-final exit 0 skips everything after it";
  if (!isNoop(parts))
    for (let i = 1; i < parts.length; i += 1)
      if (parts[i].operator === ";" &&
          parts.slice(i).every((p) => NOOP_SEGMENT.test(p.text)))
        return "a trailing no-op chain after ; replaces the real command's exit status";
  return null;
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
    const parts = splitSegments(v);
    if (parts.length === 0) {
      // Comment-only (or operator-only): the shell runs nothing, and a
      // label inside a comment is not a labelled placeholder.
      errors.push(`${rel} (${pkg.name}): comment-only ${k} script runs nothing and reads as proof: ${v}`);
      continue;
    }
    const masking = maskingShape(v, parts);
    if (masking) {
      errors.push(`${rel} (${pkg.name}): ${k} script can present as proof without running it (${masking}): ${v}`);
      continue;
    }
    if (!isNoop(parts)) continue;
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
  // No canonical per-package owner is recorded in the repo yet, so the
  // debt line names that explicitly instead of inventing an owner
  // (gate 035 on #380, finding 4); coordinator allocates.
  console.log(`allowlisted-placeholder: ${name} — owner: unassigned (coordinator allocates) — ${ALLOW[name]}`);
console.log(`check-placeholders OK (${seen.size} allowlisted scaffold packages, no new placeholders)`);
