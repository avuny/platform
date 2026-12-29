#!/usr/bin/env node
// Route-registry generator, plan/dry-run mode only (Q13 slice of the
// app-shell-first programme, PR #346 §7.2 Q13 + §5.2; lane #129).
//
// It scans this api's module tree (src/modules/<kebab-module>/ with
// hono-routes/*.route.ts, the shape products/erp/api/AGENTS.md
// already mandates) and prints the planned registry/mount map:
// one entry per module (name + mount export), every locally declared
// route identity (method + path + operationId), and any external
// route factories a module mounts (e.g. @avuny/auth/hono factories,
// whose routes are not local *.route.ts files and are therefore
// listed, never invented). The plan is diffed against the existing
// hand-written registry in src/modules/index.ts (keep / would-add /
// would-remove / mount-mismatch) so drift is visible before any
// write path exists.
//
// There is deliberately NO write/apply path: Q13's apply merges only
// after the Q14 generator-protocol design (PR #346 §5.2) is
// approved, so --apply/--write are refusals, not hidden features.
// Every refusal exits 2 with a named reason and zero writes
// (§5.2): duplicate identities (module, mount export, operationId,
// method+path, case-fold collisions), path escapes (symlink
// traversal, `..`/non-kebab route paths), and route/module
// identities that cannot be read statically. A successful plan
// also writes nothing; re-running it is byte-identical
// (deterministic sort, no timestamps).
//
// Usage: node scripts/route-registry-plan.mjs [--dry-run] [--json]
//        [--root <api-dir>]   (default: this package's directory)
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PARAM = /^:[a-z][a-zA-Z0-9]*$/;
const METHODS = new Set(["get", "post", "put", "patch", "delete", "head", "options"]);
const MOUNT_EXPORT = /^mount[A-Z][A-Za-z0-9]*Routes$/;

class Refusal extends Error {}

const refuse = (reason) => {
  throw new Refusal(reason);
};

/** Drop // and block comments, keeping string contents intact. */
function stripComments(source) {
  let out = "";
  let quote = null;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      if (ch === "\\") {
        out += ch + (next ?? "");
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      out += ch;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Resolve `path` and refuse unless it stays inside `rootReal`.
 * Symlinks anywhere on the scanned path are refused outright
 * (§5.2 symlink traversal), even when they point back inside:
 * the plan must describe the tree that is actually there.
 */
function contained(rootReal, path, label) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) refuse(`symlink traversal refused: ${label}`);
  const real = realpathSync(path);
  const rel = relative(rootReal, real);
  if (rel.startsWith(`..${sep}`) || rel === ".." || resolve(real) === resolve(rootReal, "..")) {
    refuse(`path escape refused: ${label} resolves outside the api root`);
  }
  return real;
}

function readContained(rootReal, path, label) {
  contained(rootReal, path, label);
  return readFileSync(path, "utf8");
}

/** Route/mount paths: absolute, kebab segments, :camelCase params only. */
function checkRoutePath(path, label) {
  if (typeof path !== "string" || !path.startsWith("/")) {
    refuse(`route path escape refused: ${label} path ${JSON.stringify(path)} is not absolute`);
  }
  if (path.includes("\\") || path.includes("//") || (path.length > 1 && path.endsWith("/"))) {
    refuse(`route path escape refused: ${label} path ${JSON.stringify(path)} is not normalised`);
  }
  for (const segment of path.split("/").slice(1)) {
    if (segment === "") continue; // the root mount "/"
    if (segment === ".." || segment === ".") {
      refuse(`route path escape refused: ${label} path ${JSON.stringify(path)} traverses`);
    }
    if (!KEBAB.test(segment) && !PARAM.test(segment)) {
      refuse(
        `route path refused: ${label} segment ${JSON.stringify(segment)} is not kebab-case or :camelCase`,
      );
    }
  }
}

function parseRoutes(source, label) {
  const clean = stripComments(source);
  const starts = [...clean.matchAll(/\bcreateRoute\s*\(/g)].map((m) => m.index);
  if (starts.length === 0) {
    refuse(`unparseable route identity refused: ${label} declares no createRoute`);
  }
  return starts.map((start, i) => {
    const segment = clean.slice(start, starts[i + 1] ?? clean.length);
    const field = (name) => {
      const match = segment.match(new RegExp(`\\b${name}:\\s*"([^"]*)"`));
      return match ? match[1] : null;
    };
    const method = field("method");
    const path = field("path");
    const operationId = field("operationId");
    if (!method || !path || !operationId) {
      refuse(
        `unparseable route identity refused: ${label} createRoute #${i + 1} ` +
          "needs static string method, path and operationId",
      );
    }
    if (!METHODS.has(method)) {
      refuse(`route method refused: ${label} method ${JSON.stringify(method)}`);
    }
    checkRoutePath(path, label);
    return { method, path, operationId };
  });
}

function parseMountExport(source, label) {
  const clean = stripComments(source);
  const exported = new Set();
  for (const match of clean.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (name && MOUNT_EXPORT.test(name)) exported.add(name);
    }
  }
  for (const match of clean.matchAll(/\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)) {
    if (MOUNT_EXPORT.test(match[1])) exported.add(match[1]);
  }
  if (exported.size === 0) {
    refuse(`missing mount export refused: ${label} exports no mount<Name>Routes function`);
  }
  if (exported.size > 1) {
    refuse(
      `duplicate mount identity refused: ${label} exports ${[...exported].sort().join(", ")}`,
    );
  }
  return [...exported][0];
}

function parseExternalMounts(source, label) {
  const clean = stripComments(source);
  const mounts = [];
  for (const match of clean.matchAll(
    /\bapp\.route\(\s*"([^"]*)"\s*,\s*([A-Za-z_$][\w$]*)\s*\(/g,
  )) {
    checkRoutePath(match[1], label);
    mounts.push({ mountPath: match[1], factory: match[2] });
  }
  return mounts;
}

function parseRegistry(source) {
  const clean = stripComments(source);
  const entries = [];
  for (const match of clean.matchAll(
    /\{\s*name:\s*"([^"]+)",\s*mount:\s*([A-Za-z_$][\w$]*)\s*\}/g,
  )) {
    entries.push({ name: match[1], mount: match[2] });
  }
  return entries;
}

export function planRouteRegistry(apiRoot) {
  if (!existsSync(apiRoot)) refuse(`api root not found: ${apiRoot}`);
  const rootReal = realpathSync(apiRoot);
  const modulesDir = join(rootReal, "src", "modules");
  if (!existsSync(modulesDir)) {
    refuse(`module tree not found: ${join("src", "modules")} under ${apiRoot}`);
  }
  contained(rootReal, modulesDir, "src/modules");

  const moduleNames = readdirSync(modulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort();
  if (moduleNames.length === 0) refuse("module tree is empty: src/modules has no modules");

  const seenFolded = new Map();
  for (const name of moduleNames) {
    const folded = name.toLowerCase();
    if (seenFolded.has(folded)) {
      refuse(
        `duplicate module identity refused: ${seenFolded.get(folded)} and ${name} ` +
          "collide under case-folding",
      );
    }
    seenFolded.set(folded, name);
  }
  for (const name of moduleNames) {
    if (!KEBAB.test(name)) {
      refuse(`module name refused: ${name} is not kebab-case`);
    }
  }

  const modules = [];
  const operationIds = new Map();
  const methodPaths = new Map();
  const mountExports = new Map();
  const externalFactories = new Map();

  for (const name of moduleNames) {
    const moduleDir = join(modulesDir, name);
    contained(rootReal, moduleDir, `src/modules/${name}`);
    const indexPath = join(moduleDir, "index.ts");
    if (!existsSync(indexPath)) {
      refuse(`missing module entry refused: src/modules/${name}/index.ts`);
    }
    const mount = parseMountExport(
      readContained(rootReal, indexPath, `src/modules/${name}/index.ts`),
      `src/modules/${name}/index.ts`,
    );
    if (mountExports.has(mount)) {
      refuse(
        `duplicate mount identity refused: ${mount} is exported by both ` +
          `${mountExports.get(mount)} and ${name}`,
      );
    }
    mountExports.set(mount, name);

    const routesDir = join(moduleDir, "hono-routes");
    const routes = [];
    let externalMounts = [];
    if (existsSync(routesDir)) {
      contained(rootReal, routesDir, `src/modules/${name}/hono-routes`);
      const routeIndex = join(routesDir, "index.ts");
      if (existsSync(routeIndex)) {
        externalMounts = parseExternalMounts(
          readContained(rootReal, routeIndex, `src/modules/${name}/hono-routes/index.ts`),
          `src/modules/${name}/hono-routes/index.ts`,
        );
        for (const external of externalMounts) {
          if (externalFactories.has(external.factory)) {
            refuse(
              `duplicate external mount identity refused: ${external.factory} is mounted by both ` +
                `${externalFactories.get(external.factory)} and ${name}`,
            );
          }
          externalFactories.set(external.factory, name);
        }
      }
      const routeFiles = readdirSync(routesDir, { withFileTypes: true })
        .filter((entry) => entry.name.endsWith(".route.ts"))
        .map((entry) => entry.name)
        .sort();
      const foldedFiles = new Map();
      for (const file of routeFiles) {
        const folded = file.toLowerCase();
        if (foldedFiles.has(folded)) {
          refuse(
            `duplicate route file identity refused: ${foldedFiles.get(folded)} and ${file} ` +
              `in src/modules/${name}/hono-routes collide under case-folding`,
          );
        }
        foldedFiles.set(folded, file);
        const label = `src/modules/${name}/hono-routes/${file}`;
        for (const route of parseRoutes(readContained(rootReal, join(routesDir, file), label), label)) {
          if (operationIds.has(route.operationId)) {
            refuse(
              `duplicate operationId refused: ${route.operationId} in ${operationIds.get(route.operationId)} and ${label}`,
            );
          }
          operationIds.set(route.operationId, label);
          const methodPath = `${route.method} ${route.path}`;
          if (methodPaths.has(methodPath)) {
            refuse(
              `duplicate route identity refused: ${methodPath} in ${methodPaths.get(methodPath)} and ${label}`,
            );
          }
          methodPaths.set(methodPath, label);
          routes.push({ ...route, file: label });
        }
      }
    }
    routes.sort((a, b) =>
      `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`),
    );
    externalMounts.sort((a, b) => a.factory.localeCompare(b.factory));
    modules.push({ name, mount, routes, externalMounts });
  }

  // Diff the plan against the existing hand-written registry.
  const registryPath = join(modulesDir, "index.ts");
  const existing = existsSync(registryPath)
    ? parseRegistry(readContained(rootReal, registryPath, "src/modules/index.ts"))
    : [];
  const existingByName = new Map();
  for (const entry of existing) {
    if (existingByName.has(entry.name)) {
      refuse(`duplicate registry identity refused: ${entry.name} appears twice in src/modules/index.ts`);
    }
    existingByName.set(entry.name, entry);
  }
  const plannedNames = new Set(modules.map((m) => m.name));
  const actions = [];
  for (const mod of modules) {
    const current = existingByName.get(mod.name);
    if (!current) actions.push({ action: "would-add", name: mod.name, mount: mod.mount });
    else if (current.mount !== mod.mount) {
      actions.push({
        action: "mount-mismatch",
        name: mod.name,
        mount: mod.mount,
        existingMount: current.mount,
      });
    } else actions.push({ action: "keep", name: mod.name, mount: mod.mount });
  }
  for (const entry of existing) {
    if (!plannedNames.has(entry.name)) {
      actions.push({ action: "would-remove", name: entry.name, mount: entry.mount });
    }
  }
  actions.sort((a, b) => a.name.localeCompare(b.name));

  return {
    mode: "plan",
    writes: 0,
    modules,
    registry: actions,
    inSync: actions.every((a) => a.action === "keep"),
  };
}

function renderText(plan) {
  const lines = [
    "route-registry plan (dry-run, zero writes; apply awaits Q14 protocol design)",
  ];
  for (const mod of plan.modules) {
    lines.push(`module ${mod.name} mount=${mod.mount}`);
    for (const route of mod.routes) {
      lines.push(`  ${route.method.toUpperCase()} ${route.path} operationId=${route.operationId} (${route.file})`);
    }
    for (const external of mod.externalMounts) {
      lines.push(
        `  external ${external.factory} mounted at ${external.mountPath} (routes not local *.route.ts; listed, not scanned)`,
      );
    }
  }
  lines.push("registry src/modules/index.ts:");
  for (const action of plan.registry) {
    const extra = action.existingMount ? ` (existing mount=${action.existingMount})` : "";
    lines.push(`  ${action.action} ${action.name} mount=${action.mount}${extra}`);
  }
  lines.push(plan.inSync ? "plan: in sync, no registry change planned" : "plan: registry drift above; no writes made");
  return `${lines.join("\n")}\n`;
}

function main(argv) {
  let root = join(dirname(fileURLToPath(import.meta.url)), "..");
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run" || arg === "--plan") continue;
    else if (arg === "--json") json = true;
    else if (arg === "--root") {
      i += 1;
      if (!argv[i]) refuse("--root needs a directory argument");
      root = resolve(argv[i]);
    } else if (arg === "--apply" || arg === "--write") {
      refuse(
        `${arg} refused: this generator is plan/dry-run only until the Q14 ` +
          "generator-protocol design (PR #346 §5.2) is approved",
      );
    } else {
      refuse(`unknown argument refused: ${arg}`);
    }
  }
  const plan = planRouteRegistry(root);
  process.stdout.write(json ? `${JSON.stringify(plan, null, 2)}\n` : renderText(plan));
}

const invokedAsScript =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedAsScript) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    if (error instanceof Refusal) {
      process.stderr.write(`refused: ${error.message}\n`);
      process.exit(2);
    }
    throw error;
  }
}
