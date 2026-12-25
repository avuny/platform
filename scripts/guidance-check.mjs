#!/usr/bin/env node
// Merge-blocking guidance check: size budgets, broken relative links,
// duplicated rule headings. Budgets: root AGENTS.md <=60 lines,
// product/surface <=100, package <=80, .agents/rules/* <=120,
// .agents/roles/* <=120, docs/memory/* <=120.
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { renderDecisionsIndex } from "./decisions-index.mjs";
const root = process.cwd();
const skip = new Set(["node_modules", ".git", ".turbo", "dist"]);
let files = [];
const errors = [];
(function walk(d){ for (const e of readdirSync(d,{withFileTypes:true})) {
  if (skip.has(e.name)) continue;
  const p = join(d,e.name);
  if (e.isDirectory()) walk(p);
  else if (e.name === "CLAUDE.md") errors.push(`${relative(root,p)}: CLAUDE.md is banned, AGENTS.md family is the single source`);
  else if (e.name.endsWith(".md")) files.push(p);
}})(root);
const headings = new Map();
for (const f of files) {
  const rel = relative(root,f), text = readFileSync(f,"utf8");
  const lines = text.split("\n").length;
  let budget = null;
  if (rel === "AGENTS.md") budget = 60;
  else if (/^products\/[^/]+\/AGENTS\.md$/.test(rel)) budget = 100;
  else if (/^surfaces\/[^/]+\/AGENTS\.md$/.test(rel)) budget = 100;
  else if (/^products\/[^/]+\/[^/]+\/AGENTS\.md$/.test(rel)) budget = 100;
  else if (/^packages\/[^/]+\/AGENTS\.md$/.test(rel)) budget = 80;
  else if (/^products\/[^/]+\/packages\/[^/]+\/AGENTS\.md$/.test(rel)) budget = 80;
  else if (/^\.agents\/rules\/[^/]+\.md$/.test(rel)) budget = 120;
  else if (/^\.agents\/roles\/[^/]+\.md$/.test(rel)) budget = 120;
  else if (/^docs\/memory\/[^/]+\.md$/.test(rel)) budget = 120;
  if (budget && lines > budget) errors.push(`${rel}: ${lines} lines > budget ${budget}`);
  for (const m of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
    const t = m[1]; if (/^(https?:|mailto:)/.test(t)) continue;
    if (!existsSync(resolve(dirname(f), t))) errors.push(`${rel}: broken link ${t}`);
  }
  if (rel.startsWith(".agents/rules/")) {
    for (const m of text.matchAll(/^#\s+(.+)$/gm)) {
      if (headings.has(m[1])) errors.push(`duplicate rule heading "${m[1]}" in ${rel} and ${headings.get(m[1])}`);
      headings.set(m[1], rel);
    }
  }
}
// Orphan guidance: every rule/role file must be referenced by name from
// another markdown file, or it is unreachable guidance.
const allText = files.map((f) => [relative(root,f), readFileSync(f,"utf8")]);
for (const [rel] of allText) {
  if (!/^\.agents\/(rules|roles)\/[^/]+\.md$/.test(rel)) continue;
  const name = rel.split("/").pop();
  if (!allText.some(([r,t]) => r !== rel && t.includes(name)))
    errors.push(`${rel}: orphan guidance file, referenced by no other markdown file`);
}
if (readFileSync(join(root, "docs/decisions/INDEX.md"), "utf8") !== renderDecisionsIndex(root))
  errors.push("docs/decisions/INDEX.md is stale — run `pnpm decisions-index`");
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`guidance-check OK (${files.length} markdown files)`);
