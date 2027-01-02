#!/usr/bin/env node
// Codegen pipeline (issue #50): OpenAPI snapshot per product API,
// then Orval client per surface. Generated output is committed and
// never hand-written; CI runs this and fails on any diff (drift).
// Steps run package binaries directly so the pipeline is identical
// locally and in CI without nested package-manager invocations.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, args, cwd) => {
  console.log(`$ ${cmd} ${args.join(" ")}  (in ${cwd.replace(root, ".")})`);
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
};
const tscBuild = (pkgDir) =>
  run(join(root, pkgDir, "node_modules/.bin/tsc"), ["-p", "tsconfig.build.json"], join(root, pkgDir));

// Snapshot needs built @avuny/zod + @avuny/auth + erp/api dist.
// erp/api also imports @avuny/hono + @avuny/logger (#162), whose
// exports resolve to dist, so build them before erp/api; @avuny/hono
// in turn imports @avuny/utils + @avuny/contracts/errors +
// @avuny/i18n (all dist-resolved), so the full closure builds in
// dependency order: zod first (utils/contracts depend on it).
// @avuny/auth imports @avuny/hono since the hono-routes split
// (#174), so logger + hono build BEFORE auth, and erp-db (which
// depends on @avuny/auth) builds after it. Building auth first
// only passed locally on a stale hono dist; clean CI failed with
// "Cannot find module '@avuny/hono'" (PR #250, verify 161058436700).
// @avuny/jobs joined the closure when erp/api wired the dispatcher
// composition (#140 slice 11C0); without it clean CI fails the same
// way on '@avuny/jobs'.
for (const pkg of [
  "packages/zod",
  "packages/utils",
  "packages/contracts",
  "packages/i18n",
  "packages/logger",
  "packages/hono",
  "packages/auth",
  "packages/messaging",
  "packages/jobs",
  "products/erp/packages/db",
  "packages/api-client",
  "products/erp/api",
]) {
  if (existsSync(join(root, pkg, "tsconfig.build.json"))) tscBuild(pkg);
}
run("node", ["scripts/write-openapi-snapshot.mjs"], join(root, "products/erp/api"));
// Clean each generated tree before regenerating (#50): Orval
// overwrites the files it emits but does not delete files it no
// longer emits, so a stale orphan model survives every regen and
// the drift step stays green over a tree generation cannot
// reproduce (web carried five such orphans mobile never had).
// Removing the whole generated dir first makes the committed
// tree exactly what generation produces; anything hand-written
// under src/api/ would be deleted, which is the point — only
// *-api.ts wrappers outside it may import the generated client.
for (const surface of ["products/erp/web", "products/erp/mobile"]) {
  // MUTATION BREAK (temporary, F1 red proof PR #453): clean disabled
  void surface;
}
// Orval per surface (books `single` mode default).
run(
  join(root, "products/erp/web/node_modules/.bin/orval"),
  ["--config", "orval.config.ts"],
  join(root, "products/erp/web"),
);
run(
  join(root, "products/erp/mobile/node_modules/.bin/orval"),
  ["--config", "orval.config.ts"],
  join(root, "products/erp/mobile"),
);
console.log("codegen done — commit any diff; CI drift step enforces it");
