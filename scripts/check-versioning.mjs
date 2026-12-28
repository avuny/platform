#!/usr/bin/env node
// Versioning guard (#283, parent #101/#143): enforces docs/versioning.md
// mechanically — a bump is version + changelog entry + proof links, or
// no merge. Every package stays 0.0.0 until proven; the root package
// stays 0.0.0; a bumped package needs a Keep-a-Changelog entry beside
// it carrying the proof PR, exact head, CI run, captures, review
// records and the not-proven list; the root CHANGELOG.md is an index
// of links to per-package changelogs only. Major / 1.0.0 is Khaled's
// alone, so this guard rejects it outright rather than guessing at
// an owner ruling. Usage: node scripts/check-versioning.mjs [root]
// (root defaults to the current directory; fixtures under
// scripts/fixtures/ are skipped when scanning the real tree and are
// exercised directly by check-versioning.test.mjs).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(process.argv[2] ?? process.cwd());
const skip = new Set(["node_modules", ".git", ".turbo", "dist"]);
const pkgs = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const p = join(d, e.name);
    if (relative(root, p).startsWith(join("scripts", "fixtures"))) continue;
    if (e.isDirectory()) walk(p);
    else if (e.name === "package.json") pkgs.push(p);
  }
})(root);

const errors = [];
const bumped = [];
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// Proof-link requirements for a bumped package's changelog entry
// (docs/versioning.md §3): each must be present or the bump is rejected.
const PROOF = [
  ["proof PR link", /github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+/],
  ["exact head SHA", /\b[0-9a-f]{40}\b/],
  ["CI run link", /github\.com\/[^/\s]+\/[^/\s]+\/actions\/runs\/\d+/],
  ["captures (Captures: label)", /Captures:/],
  ["review records (Review records: label)", /Review records:/],
  ["not-proven list (Not proven: label)", /Not proven:/],
];

for (const f of pkgs) {
  const rel = relative(root, f);
  const dir = dirname(f);
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(f, "utf8"));
  } catch {
    errors.push(`${rel}: invalid JSON`);
    continue;
  }
  const changelog = join(dir, "CHANGELOG.md");
  const isRoot = dir === root;
  if (pkg.version === undefined) {
    // A versionless package is only the private test-harness shape
    // (tests/postgres); anything else must declare its version so a
    // bump cannot hide by deleting the field.
    if (!pkg.private)
      errors.push(`${rel} (${pkg.name ?? "?"}): missing version (only private test harnesses may omit it)`);
    continue;
  }
  if (!SEMVER.test(pkg.version)) {
    errors.push(`${rel} (${pkg.name ?? "?"}): version "${pkg.version}" is not plain semver x.y.z`);
    continue;
  }
  if (isRoot && pkg.version !== "0.0.0")
    errors.push(`${rel}: root package stays 0.0.0 (docs/versioning.md §2), found ${pkg.version}`);
  if (Number(pkg.version.split(".")[0]) >= 1)
    errors.push(`${rel} (${pkg.name ?? "?"}): ${pkg.version} is major / 1.0.0 territory — Khaled's alone, never guard-approved`);
  if (pkg.version === "0.0.0") {
    if (!isRoot && existsSync(changelog))
      errors.push(`${relative(root, changelog)}: changelog beside a 0.0.0 package — changelogs are created only for proven/bumped surfaces (§3)`);
    continue;
  }
  bumped.push({ dir, rel, version: pkg.version, name: pkg.name ?? "?" });
  if (!existsSync(changelog)) {
    errors.push(`${rel} (${pkg.name ?? "?"}): bumped to ${pkg.version} with no CHANGELOG.md beside it — a bump is version + changelog entry + proof links, or no merge (§3)`);
    continue;
  }
  const text = readFileSync(changelog, "utf8");
  const changelogRel = relative(root, changelog);
  if (!/^## \[Unreleased\]/m.test(text))
    errors.push(`${changelogRel}: missing "## [Unreleased]" section (§3)`);
  const heading = new RegExp(`^## \\[${pkg.version.replaceAll(".", "\\.")}\\] - \\d{4}-\\d{2}-\\d{2}`, "m");
  const at = text.search(heading);
  if (at === -1) {
    errors.push(`${changelogRel}: no "## [${pkg.version}] - YYYY-MM-DD" entry matching the bumped version (§3)`);
  } else {
    // Proof is checked inside this bump's own entry only (up to the
    // next "## " section): an older released entry carrying proof
    // links must not satisfy a new version whose entry has none.
    const rest = text.slice(at);
    const next = rest.slice(3).search(/^## /m);
    const entry = next === -1 ? rest : rest.slice(0, next + 3);
    if (!/^### (Added|Changed|Deprecated|Removed|Fixed|Security)/m.test(entry))
      errors.push(`${changelogRel}: entry is not categorised (### Added / Changed / Fixed / …) (§3)`);
    for (const [label, pattern] of PROOF)
      if (!pattern.test(entry))
        errors.push(`${changelogRel}: bump entry missing ${label} — missing proof links = the bump PR is rejected (§3)`);
  }
}

// Root changelog is an index only, created in the first bump PR (§3).
const rootChangelog = join(root, "CHANGELOG.md");
if (bumped.length > 0) {
  if (!existsSync(rootChangelog)) {
    errors.push("CHANGELOG.md: bumped packages exist but the root changelog index is missing (§3)");
  } else {
    const text = readFileSync(rootChangelog, "utf8");
    if (/^## \[\d+\.\d+\.\d+\]/m.test(text))
      errors.push("CHANGELOG.md: root changelog is an index of links only; version entries never live at the root (§3)");
    for (const b of bumped) {
      const link = `${relative(root, b.dir)}/CHANGELOG.md`;
      if (!text.includes(link))
        errors.push(`CHANGELOG.md: root index does not link ${link} (§3)`);
    }
  }
} else if (existsSync(rootChangelog)) {
  errors.push("CHANGELOG.md: root changelog index exists but no package is bumped — it is created in the first bump PR (§3)");
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(
  `check-versioning OK (${pkgs.length} package.json, ${bumped.length} bumped with changelog + proof links, root 0.0.0)`,
);
