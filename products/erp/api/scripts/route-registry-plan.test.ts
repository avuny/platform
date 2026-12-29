// Fixture proof for route-registry-plan.mjs (Q13 dry-run slice,
// PR #346 §7.2 Q13 + §5.2; lane #129): the plan describes the real
// module tree and every refusal exits 2 with a named reason and
// zero writes. This package's test runner is vitest, so the proof
// lives here and spawns the tool exactly as a human would run it.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const tool = join(here, "route-registry-plan.mjs");
const fixture = (name: string) =>
  join(here, "fixtures", "route-registry", name);
const run = (root: string, extra: string[] = []) =>
  spawnSync(process.execPath, [tool, "--dry-run", "--root", root, ...extra], {
    encoding: "utf8",
  });

interface PlanModule {
  name: string;
  mount: string;
  routes: { method: string; path: string; operationId: string }[];
  externalMounts: { mountPath: string; factory: string }[];
}
interface Plan {
  mode: string;
  writes: number;
  inSync: boolean;
  modules: PlanModule[];
  registry: { action: string; name: string; mount: string }[];
}
const planOf = (stdout: string): Plan => JSON.parse(stdout) as Plan;

/** Recursive name+content snapshot, to prove zero writes. */
function snapshot(root: string): string {
  const entries: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isSymbolicLink()) {
        entries.push(`${relative(root, path)} -> symlink`);
      } else {
        const hash = createHash("sha256")
          .update(readFileSync(path))
          .digest("hex");
        entries.push(`${relative(root, path)} ${hash} ${statSync(path).mtimeMs}`);
      }
    }
  };
  walk(root);
  return entries.sort().join("\n");
}

describe("route-registry plan (dry-run only)", () => {
  it("valid two-module tree plans in sync, deterministically, zero writes", () => {
    const root = fixture("valid-two-modules");
    const before = snapshot(root);
    const first = run(root, ["--json"]);
    const second = run(root, ["--json"]);
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toBe(second.stdout);
    const plan = planOf(first.stdout);
    expect(plan.mode).toBe("plan");
    expect(plan.writes).toBe(0);
    expect(plan.inSync).toBe(true);
    expect(plan.modules.map((m) => [m.name, m.mount])).toEqual([
      ["auth", "mountAuthModuleRoutes"],
      ["billing", "mountBillingModuleRoutes"],
    ]);
    expect(
      plan.modules[1]?.routes.map(
        (r) => `${r.method} ${r.path} ${r.operationId}`,
      ),
    ).toEqual([
      "get /billing/invoices listInvoices",
      "get /billing/invoices/:invoiceId getInvoice",
    ]);
    expect(plan.modules[0]?.externalMounts).toEqual([
      { mountPath: "/", factory: "createAuthRoutes" },
    ]);
    expect(snapshot(root)).toBe(before);
  });

  it("registry drift is planned, not written: would-add and would-remove", () => {
    const root = fixture("drift-registry");
    const before = snapshot(root);
    const r = run(root, ["--json"]);
    expect(r.status, r.stderr).toBe(0);
    const plan = planOf(r.stdout);
    expect(plan.inSync).toBe(false);
    expect(plan.registry.map((a) => `${a.action} ${a.name}`)).toEqual([
      "keep auth",
      "would-remove legacy",
      "would-add reports",
    ]);
    expect(snapshot(root)).toBe(before);
  });

  const refusals: [string, RegExp][] = [
    ["duplicate-operation-id", /duplicate operationId refused: getMe/],
    ["duplicate-method-path", /duplicate route identity refused: get \/auth\/me/],
    ["duplicate-registry-identity", /duplicate registry identity refused: auth/],
    ["path-escape-route", /route path escape refused: .* traverses/],
    ["non-kebab-module", /module name refused: authModule is not kebab-case/],
    ["missing-mount-export", /missing mount export refused/],
    ["unparseable-route", /unparseable route identity refused/],
  ];

  for (const [name, pattern] of refusals) {
    it(`refusal exits 2 with zero writes: ${name}`, () => {
      const root = fixture(name);
      const before = snapshot(root);
      const r = run(root);
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toMatch(pattern);
      expect(r.stdout).toBe("");
      expect(snapshot(root)).toBe(before);
    });
  }

  // Case-fold and symlink fixtures are built at runtime: a committed
  // Auth/ + auth/ pair breaks tsc's casing check for this package,
  // and a committed symlink is not portable across checkouts.
  it("duplicate module identity under case-folding is refused, zero writes", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      cpSync(join(root, "src/modules/auth"), join(root, "src/modules/Auth"), {
        recursive: true,
      });
      const before = snapshot(root);
      const r = run(root);
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toMatch(
        /duplicate module identity refused: Auth and auth/,
      );
      expect(snapshot(root)).toBe(before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("symlink traversal out of the module tree is refused, zero writes", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      const outside = join(tmp, "outside.route.ts");
      const routeFile = join(
        root,
        "src/modules/auth/hono-routes/get-me.route.ts",
      );
      cpSync(routeFile, outside);
      rmSync(routeFile);
      symlinkSync(outside, routeFile);
      const before = snapshot(root);
      const r = run(root);
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toMatch(/symlink traversal refused/);
      expect(snapshot(root)).toBe(before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("--apply and --write are refused: no write path before Q14 design", () => {
    for (const flag of ["--apply", "--write"]) {
      const r = spawnSync(process.execPath, [tool, flag], {
        encoding: "utf8",
      });
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toMatch(/plan\/dry-run only until the Q14/);
    }
  });

  it("unknown arguments are refused", () => {
    const r = spawnSync(process.execPath, [tool, "--frobnicate"], {
      encoding: "utf8",
    });
    expect(r.status, r.stdout).toBe(2);
    expect(r.stderr).toMatch(/unknown argument refused: --frobnicate/);
  });

  it("the real ERP api tree plans in sync with its hand-written registry", () => {
    const r = run(join(here, ".."), ["--json"]);
    expect(r.status, r.stderr).toBe(0);
    const plan = planOf(r.stdout);
    expect(plan.inSync).toBe(true);
    expect(plan.modules.map((m) => m.name)).toEqual(["auth"]);
    expect(
      plan.modules[0]?.routes.map(
        (route) => `${route.method} ${route.path} ${route.operationId}`,
      ),
    ).toEqual(["get /auth/me getMe"]);
    expect(plan.modules[0]?.externalMounts.map((m) => m.factory)).toEqual([
      "createAuthRoutes",
      "createOtpRoutes",
      "createSignUpRoutes",
    ]);
  });
});
