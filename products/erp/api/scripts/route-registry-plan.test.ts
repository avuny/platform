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
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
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

interface PlanOverride {
  target: string;
  value: string;
  reason: string;
}
interface PlanModule {
  name: string;
  mount: string;
  routes: {
    method: string;
    path: string;
    operationId: string;
    override?: PlanOverride;
  }[];
  externalMounts: {
    mountPath: string;
    factory: string;
    ownership: string;
    conditional: boolean;
    condition?: string;
    override?: PlanOverride;
  }[];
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
      { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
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
      const before = snapshot(tmp);
      const r = run(root);
      expect(r.status, r.stdout).toBe(2);
      expect(r.stderr).toMatch(/symlink traversal refused/);
      expect(snapshot(tmp)).toBe(before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

// Gate 8200334319 cure proof: every adversarial source form the
  // gate named is refused fail-closed, built by mutating the valid
  // fixture so no extra fixture trees are committed.
  const mutations: [string, (root: string, tmp: string) => void, RegExp][] = [
    [
      "concatenated route path",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('path: "/auth/me"', 'path: "/auth" + "/me"')),
      /not one static string/,
    ],
    [
      "spread overriding route identity",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('operationId: "getMe"', 'operationId: "getMe", ...overrides')),
      /spread/,
    ],
    [
      "global error spread at route top level",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('operationId: "getMe"', 'operationId: "getMe", ...globalErrorResponses')),
      /spread/,
    ],
    [
      "other spread inside responses",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('operationId: "getMe" }', 'operationId: "getMe", responses: { ...overrides } }')),
      /spread/,
    ],
    [
      "duplicate route field",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('path: "/auth/me"', 'path: "/auth/me", path: "/admin"')),
      /mentions path 2 times|exactly one static path/,
    ],
    [
      "string-only mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export const label = "export { mountAuthModuleRoutes }";\n'),
      /missing mount export/,
    ],
    [
      "regex-literal fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => "export const marker = /export { mountAuthModuleRoutes }/;\n"),
      /missing mount export/,
    ],
    [
      "control-flow regex fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'if (true) /export { mountAuthModuleRoutes }/.test("x");\nexport {};\n'),
      /missing mount export/,
    ],
    [
      "postfix division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let count = 4; count++ / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "spaced postfix division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let count = 4; count /*c*/ ++ / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "commented control-flow regex fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'if /*c*/ (true) /export { mountAuthModuleRoutes }/.test("x");\nexport {};\n'),
      /missing mount export/,
    ],
    [
      "for-await regex fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'async function f() { for await (const x of y) /export { mountAuthModuleRoutes }/.test("x"); }\nexport {};\n'),
      /missing mount export/,
    ],
    [
      "member-keyword division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'helpers.if(true) / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "unicode identifier ending in keyword hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'function \u03b1if(x: boolean): number { return x ? 4 : 2; } \u03b1if(true) / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "private member keyword hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'class H { #if() { return 4; } run() { return this.#if() / 2; } } new H().run(); app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "combining-mark postfix division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let \u00e9\u0301 = 4; \u00e9\u0301++ / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "masked string operand division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const n = <any>"4" / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "masked template operand division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const n = <any>`4` / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "masked regex operand division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const n = /4/ / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "undertie postfix division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let a\u203f = 4; a\u203f++ / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "non-null assertion division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let x = 4; x! / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "string non-null assertion division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const n = <any>"4"! / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "of identifier division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let of = 4; of / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "ambiguous brace slash hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const n = <any>{} / 2; app.route("/admin", createAuthRoutes(deps))')),
      /ambiguous/,
    ],
    [
      "template interpolation mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const s = `${app.route("/admin", createAuthRoutes(deps))}`; app.route("/", createAuthRoutes(deps))')),
      /template interpolation/,
    ],
    [
      "nested-brace template interpolation mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const s = `${({}, app.route("/admin", createAuthRoutes(deps)))}`; app.route("/", createAuthRoutes(deps))')),
      /template interpolation/,
    ],
    [
      "prefix negation regex hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'function f() { return !/"/.test("x"); } f(); app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "for-await-of regex hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'async function f() { for await (const x of /"/.source) {} } f(); app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "method call named for hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const helpers = { for: Math.abs }; let of = 4; helpers.for(of / 2); app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "double non-null assertion division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let x = 4; x!! / 2; app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "for-of right-hand of division hiding external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'let of = 4; for (const x of of / 2) {} app.route("/admin", createAuthRoutes(deps))')),
      /outside the auth owned prefix/,
    ],
    [
      "optional-chain template interpolation mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const s = `${app?.route("/admin", createAuthRoutes(deps))}`; app.route("/", createAuthRoutes(deps))')),
      /template interpolation/,
    ],
    [
      "default export beside regex fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export default /export { mountAuthModuleRoutes }/;\n'),
      /uses a default or star export/,
    ],
    [
      "instanceof regex fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export const b = ({} as any) instanceof /export { mountAuthModuleRoutes }/; export {};\n'),
      /missing mount export/,
    ],
    [
      "extends regex fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'class A extends /export { mountAuthModuleRoutes }/ {} export {};\n'),
      /missing mount export/,
    ],
    [
      "spread regex fake mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export const y = [.../export { mountAuthModuleRoutes }/.source]; export {};\n'),
      /missing mount export/,
    ],
    [
      "aliased app.route prefix",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const prefix = "/";\n  app.route(prefix, createAuthRoutes(deps))')),
      /unparseable external mount/,
    ],
    [
      "variable-backed registry name",
      (root) => mutate(root, "src/modules/index.ts",
        (src) => src.replace('name: "auth"', "name: legacyName")),
      /unparseable registry/,
    ],
    [
      "case-fold operationId collision",
      (root) => mutate(root, "src/modules/billing/hono-routes/list-invoices.route.ts",
        (src) => src.replace(/operationId: "[^"]*"/, 'operationId: "GETME"')),
      /operationId refused|duplicate operationId/,
    ],
    [
      "case-fold registry collision",
      (root) => mutate(root, "src/modules/index.ts",
        (src) => src.replace('name: "billing"', 'name: "AUTH"')),
      /duplicate registry identity/,
    ],
    [
      "missing hono-routes tree",
      (root) => rmSync(join(root, "src/modules/billing/hono-routes"), { recursive: true }),
      /missing route tree/,
    ],
    [
      "dangling hono-routes symlink",
      (root, tmp) => {
        rmSync(join(root, "src/modules/billing/hono-routes"), { recursive: true });
        symlinkSync(join(tmp, "nope"), join(root, "src/modules/billing/hono-routes"));
      },
      /symlink traversal/,
    ],
    [
      "ancestor src symlink",
      (root) => {
        renameSync(join(root, "src"), join(root, "real-src"));
        symlinkSync(join(root, "real-src"), join(root, "src"));
      },
      /symlink traversal/,
    ],
    [
      "external mount outside owned prefix",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/",', 'app.route("/admin",')),
      /ownership refused/,
    ],
    // Gate 8206596165 cure proof: F-01 local prefix ownership,
    // F-02 unsupported external-mount syntax refuses instead of
    // being silently omitted, F-04 kebab route filenames.
    [
      "local route outside owned prefix",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('path: "/auth/me"', 'path: "/admin/users"')),
      /route ownership refused: .* outside the auth owned prefix/,
    ],
    [
      "local route at root outside owned prefix",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('path: "/auth/me"', 'path: "/"')),
      /route ownership refused/,
    ],
    [
      "local route sharing module name as segment prefix",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('path: "/auth/me"', 'path: "/authx/me"')),
      /route ownership refused/,
    ],
    [
      "optional-chain external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'app?.route("/admin", createAuthRoutes(deps))')),
      /unparseable external mount/,
    ],
    [
      "optional-call external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'app.route?.("/admin", createAuthRoutes(deps))')),
      /unparseable external mount/,
    ],
    [
      "unicode-escaped app receiver",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          '\\u0061pp.route("/admin", createAuthRoutes(deps))')),
      /Unicode-escaped identifier/,
    ],
    [
      "unicode-escaped route property",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'app.\\u0072oute("/admin", createAuthRoutes(deps))')),
      /Unicode-escaped identifier/,
    ],
    [
      "comment-separated external mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'app /*c*/ . /*c*/ route("/admin", createAuthRoutes(deps))')),
      /unparseable external mount/,
    ],
    [
      "computed route member mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'app["route"]("/admin", createAuthRoutes(deps))')),
      /computed/,
    ],
    [
      "concatenated computed route member on other receiver",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'router["rou" + "te"]("/admin", createAuthRoutes(deps))')),
      /computed/,
    ],
    [
      "aliased route method mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const mountRoute = app.route; mountRoute("/admin", createAuthRoutes(deps))')),
      /references \.route outside a canonical/,
    ],
    [
      "destructured route method mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const { route } = app; route("/admin", createAuthRoutes(deps))')),
      /destructures route from app/,
    ],
    [
      "mount spelled in a route file",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\napp.route("/admin", createAdminRoutes(deps));\n`),
      /references \.route in a route file/,
    ],
    [
      "extra app.get registration beside declared route in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const app: any; declare const handler: any; app.get("/auth/hidden", handler);\n`),
      /registers via app\.get/,
    ],
    [
      "extra app.post registration beside declared route in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const app: any; declare const handler: any; app.post("/auth/hidden", handler);\n`),
      /registers via app\.post/,
    ],
    [
      "app.openapi of imported route in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const importedRoute: any; declare const handler: any; export function registerHiddenRoute(app: any): void { app.openapi(importedRoute, handler); }\n`),
      /does not register a createRoute declared in this file/,
    ],
    [
      "aliased receiver registration in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const router: any; declare const handler: any; router.get("/auth/hidden", handler);\n`),
      /registers via router\.get/,
    ],
    [
      "computed handler member in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const app: any; declare const handler: any; app["get"]("/auth/hidden", handler);\n`),
      /computed member/,
    ],
    [
      "optional-chained registration in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const app: any; declare const handler: any; app?.get("/auth/hidden", handler);\n`),
      /registers via app\.get/,
    ],
    [
      "destructured handler method in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const router: any; declare const handler: any; const { get } = router; get("/auth/hidden", handler);\n`),
      /destructures a handler method/,
    ],
    [
      "renamed register parameter in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const handler: any; export function registerHiddenRoute(router: any): void { router.get("/auth/hidden", handler); }\n`),
      /first parameter is not named app/,
    ],
    [
      "app passed to helper in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const helper: any; export function registerHiddenRoute(app: any): void { helper(app); }\n`),
      /references app outside/,
    ],
    [
      "declared route registered twice in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const handler: any; export function registerGetMeRoute(app: any): void { app.openapi(route, handler); app.openapi(route, handler); }\n`),
      /registers declared route route more than once/,
    ],
    [
      "middleware on undeclared path in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const mw: any; export function registerGetMeRoute(app: any): void { app.use("/auth/hidden", mw); }\n`),
      /not middleware on a route path declared in this file/,
    ],
    [
      "shadowed declared route identity in route file (gate B1)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const importedRoute: any; declare const handler: any; export function registerGetMeRoute(app: any): void { const route = importedRoute; app.openapi(route, handler); }\n`),
      /shadowed, imported or redeclared/,
    ],
    // Gate 8265007369 F-01: a destructured or nested binding of
    // the declared identity shadows it just as an ordinary
    // redeclaration does; app.openapi(<ident>, ...) would then
    // register a different route object than the parsed one.
    [
      "object-destructured declared route identity in route file (gate 8265007369 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src.replace("export const route =", "const getMeRoute =")}\ndeclare const otherRoutes: any; declare const handler: any; export function registerGetMeRoute(app: any): void { const { getMeRoute } = otherRoutes; app.openapi(getMeRoute, handler); }\n`),
      /shadowed, imported or redeclared \(including by a destructured or nested binding\)/,
    ],
    [
      "destructured parameter shadows declared route identity (gate 8265007369 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src.replace("export const route =", "const getMeRoute =")}\ndeclare const handler: any; export function registerGetMeRoute(app: any, { getMeRoute }: any): void { app.openapi(getMeRoute, handler); }\n`),
      /shadowed, imported or redeclared \(including by a destructured or nested binding\)/,
    ],
    [
      "nested-block array destructuring shadows declared route identity (gate 8265007369 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src.replace("export const route =", "const getMeRoute =")}\ndeclare const otherRouteList: any; declare const handler: any; export function registerGetMeRoute(app: any): void { { const [getMeRoute] = otherRouteList; app.openapi(getMeRoute, handler); } }\n`),
      /shadowed, imported or redeclared \(including by a destructured or nested binding\)/,
    ],
    [
      "direct app.get registration in route index",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'app.get("/admin/users", handler); app.route("/", createAuthRoutes(deps))')),
      /registers routes outside canonical/,
    ],
    [
      "aliased app direct registration in route index",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const router = app; router.get("/admin", handler); app.route("/", createAuthRoutes(deps))')),
      /registers routes outside canonical|references app outside/,
    ],
    [
      "destructured handler method from app in route index",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const { get } = app; get("/admin", handler); app.route("/", createAuthRoutes(deps))')),
      /references app outside|registers routes outside canonical/,
    ],
    [
      "destructured handler method from alias in route index",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const { get } = router; get("/admin", handler); app.route("/", createAuthRoutes(deps))')),
      /destructures a handler method|registers routes outside canonical/,
    ],
    [
      "renamed mount parameter direct registration in route index",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src
          .replace("app: FixtureApp", "router: FixtureApp")
          .replace('app.route("/", createAuthRoutes(deps))',
            'router.get("/admin", handler)')),
      /registers routes outside canonical|app parameters/,
    ],
    [
      "app passed to arbitrary helper in route index",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'helper(app); app.route("/", createAuthRoutes(deps))')),
      /references app outside/,
    ],
    [
      "computed handler member mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'router["get"]("/admin", handler); app.route("/", createAuthRoutes(deps))')),
      /computed \["get"\] member/,
    ],
    [
      "single-quoted external mount re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => "export { mountReportsRoutes as mountAuthModuleRoutes } from '../reports/index.js';\n"),
      /re-exports values from/,
    ],
    [
      "comment-separated single-quoted external mount re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => "export { mountReportsRoutes as mountAuthModuleRoutes } /*c*/ from /*c*/ '../reports/index.js';\n"),
      /re-exports values from/,
    ],
    [
      "chained registration on app.route return value",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'app.route("/", createAuthRoutes(deps)).get("/admin", handler)')),
      /registers routes outside canonical/,
    ],
    [
      "returned app.route mount",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'return app.route("/", createAuthRoutes(deps))')),
      /not a plain statement/,
    ],
    // Gate 8265007369 F-02: the symbol the module index
    // re-exports must be the exact runtime export of the route
    // index, with the scanned app.route calls inside its body.
    [
      "missing mount export in route index (gate 8265007369 F-02)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("export function mountAuthModuleRoutes", "function mountAuthModuleRoutes")),
      /mount export identity refused: .* does not export mountAuthModuleRoutes as a runtime symbol/,
    ],
    [
      "renamed mount export in route index (gate 8265007369 F-02)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("mountAuthModuleRoutes", "mountOtherRoutes")),
      /mount export identity refused: .* does not declare mountAuthModuleRoutes as a runtime function/,
    ],
    [
      "type-only mount export in route index (gate 8265007369 F-02)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => `${src.replace("export function mountAuthModuleRoutes", "function mountAuthModuleRoutes")}export type { mountAuthModuleRoutes };\n`),
      /mount export identity refused: .* exports mountAuthModuleRoutes only as a type, alias or re-export/,
    ],
    [
      "unrelated helper holds app.route beside empty mount export (gate 8265007369 F-02)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace(
          "export function mountAuthModuleRoutes(app: FixtureApp, deps: unknown): void {\n  app.route(\"/\", createAuthRoutes(deps));\n  registerGetMeRoute(app);\n}",
          "export function mountAuthModuleRoutes(): void {}\nfunction helper(app: FixtureApp, deps: unknown): void { app.route(\"/\", createAuthRoutes(deps)); registerGetMeRoute(app); }")),
      /mount export identity refused: .* references app outside the exported mountAuthModuleRoutes body/,
    ],
    // Gate 8266430219 F-01: export alone is not registration.
    // Each local declaration must be reachable from the exact
    // exported mount through an identity import + exactly one
    // plain top-level register<Name>Route(app, ...) call whose
    // body registers it via one plain top-level app.openapi.
    [
      "register import and call removed from mount (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src
          .replace('import { registerGetMeRoute } from "./get-me.route.js";\n', "")
          .replace("  registerGetMeRoute(app);\n", "")),
      /unregistered route declaration refused: src\/modules\/auth\/hono-routes\/get-me\.route\.ts declares route .* via registerGetMeRoute, but mountAuthModuleRoutes .* does not identity-import and call registerGetMeRoute\(app, \.\.\.\)/,
    ],
    [
      "register call removed, import kept (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("  registerGetMeRoute(app);\n", "")),
      /imports registerGetMeRoute from \.\/get-me\.route\.js but never calls it/,
    ],
    [
      "register import removed, call kept (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('import { registerGetMeRoute } from "./get-me.route.js";\n', "")),
      /references registerGetMeRoute without an identity import|references app outside its parameter declaration/,
    ],
    [
      "orphan exported route declaration file (gate 8266430219 F-01)",
      (root) => writeFileSync(
        join(root, "src/modules/auth/hono-routes/orphan.route.ts"),
        'declare const createRoute: (config: { method: string; path: string; operationId: string }) => unknown;\n' +
          'export const orphanRoute = createRoute({ method: "get", path: "/auth/orphan", operationId: "getOrphan" });\n',
      ),
      /unregistered route declaration refused: .*orphan\.route\.ts declared route orphanRoute is not registered via app\.openapi/,
    ],
    [
      "conditional register delegation (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("registerGetMeRoute(app);", "if (deps) registerGetMeRoute(app);")),
      /calls registerGetMeRoute other than as a plain top-level statement|mount or delegation is not a plain statement/,
    ],
    [
      "nested-block register delegation (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("registerGetMeRoute(app);", "{ registerGetMeRoute(app); }")),
      /calls registerGetMeRoute only in a nested or conditional statement/,
    ],
    [
      "register delegation called twice (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("registerGetMeRoute(app);", "registerGetMeRoute(app);\n  registerGetMeRoute(app);")),
      /calls registerGetMeRoute\(app, \.\.\.\) 2 times .* exactly one delegation/,
    ],
    [
      "early return before register delegation (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("registerGetMeRoute(app);", "return;\n  registerGetMeRoute(app);")),
      /has return before registerGetMeRoute\(app, \.\.\.\) delegation/,
    ],
    // Gate 8267354533 F-01: external factory mounts are
    // classified truthfully. A plain top-level mount is
    // unconditional; a plain mount inside a plain top-level
    // if (condition) { ... } block without else is conditional
    // and inventories with its condition (positive cases below,
    // as the real auth tree's deps-gated factories require).
    // Every other nesting -- literal-false condition, else,
    // nested block, try/catch/finally, loop, callback, switch,
    // ternary/&&, unbraced or deeper conditional -- and any
    // mount after a preceding return/throw/await, or with an
    // exit inside its conditional block before it, never
    // provably executes as inventoried and must refuse instead
    // of planning as live or conditional. The exit mutations
    // delegate first so the refusal isolates the external-mount
    // guard, not the delegation guard.
    [
      "false conditional braced external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (false) { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is in a literal-false conditional if \(false\) inside mountAuthModuleRoutes/,
    ],
    [
      "negated-true conditional external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (!true) { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is in a literal-false conditional if \(!true\) inside mountAuthModuleRoutes/,
    ],
    [
      "zero conditional external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (0) { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is in a literal-false conditional if \(0\) inside mountAuthModuleRoutes/,
    ],
    [
      "null conditional external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (null) { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is in a literal-false conditional if \(null\) inside mountAuthModuleRoutes/,
    ],
    [
      "undefined conditional external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (undefined) { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is in a literal-false conditional if \(undefined\) inside mountAuthModuleRoutes/,
    ],
    [
      "empty-string conditional external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if ("") { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is in a literal-false conditional if \(""\) inside mountAuthModuleRoutes/,
    ],
    [
      "unbraced conditional external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (false) app.route("/", createAuthRoutes(deps));')),
      /mount or delegation is not a plain statement/,
    ],
    [
      "nested-block external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          '{ app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "else-branch braced external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (deps) {} else { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "try-block external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'try { app.route("/", createAuthRoutes(deps)); } catch {}')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "catch-block external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'try {} catch { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "loop external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'while (false) { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "callback external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          '[1].forEach(() => { app.route("/", createAuthRoutes(deps)); });')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "second external mount literal-false conditional beside canonical mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'app.route("/", createAuthRoutes(deps));\n  if (false) { app.route("/auth", createOtpRoutes(deps)); }')),
      /app\.route call is in a literal-false conditional if \(false\) inside mountAuthModuleRoutes/,
    ],
    [
      "second external mount else-branch beside canonical mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'app.route("/", createAuthRoutes(deps));\n  if (deps) {} else { app.route("/auth", createOtpRoutes(deps)); }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "conditional external mount with else attached (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (deps.otp) { app.route("/", createAuthRoutes(deps)); } else {}')),
      /whose if block has an else branch/,
    ],
    [
      "else-if conditional external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (deps) {} else if (deps.otp) { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "nested conditional external mount at depth three (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (deps) { if (deps.otp) { app.route("/", createAuthRoutes(deps)); } }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "finally-block external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'try {} finally { app.route("/", createAuthRoutes(deps)); }')),
      /app\.route call is only in a nested or conditional statement inside mountAuthModuleRoutes/,
    ],
    [
      "switch external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'switch (deps) { case deps: app.route("/", createAuthRoutes(deps)); break; }')),
      /mount or delegation is not a plain statement|app\.route call is only in a nested or conditional statement/,
    ],
    [
      "logical-and external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'deps && app.route("/", createAuthRoutes(deps));')),
      /mount or delegation is not a plain statement/,
    ],
    [
      "ternary external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'deps ? app.route("/", createAuthRoutes(deps)) : undefined;')),
      /mount or delegation is not a plain statement/,
    ],
    [
      "return before external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace(
          'app.route("/", createAuthRoutes(deps));\n  registerGetMeRoute(app);',
          'registerGetMeRoute(app);\n  return;\n  app.route("/", createAuthRoutes(deps));')),
      /has return before app\.route\(\.\.\.\) external mount in mountAuthModuleRoutes/,
    ],
    [
      "throw before external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace(
          'app.route("/", createAuthRoutes(deps));\n  registerGetMeRoute(app);',
          'registerGetMeRoute(app);\n  throw new Error("unreachable");\n  app.route("/", createAuthRoutes(deps));')),
      /has throw before app\.route\(\.\.\.\) external mount in mountAuthModuleRoutes/,
    ],
    [
      "await before external mount in async mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src
          .replace("export function mountAuthModuleRoutes", "export async function mountAuthModuleRoutes")
          .replace(
            'app.route("/", createAuthRoutes(deps));\n  registerGetMeRoute(app);',
            'registerGetMeRoute(app);\n  await deps;\n  app.route("/", createAuthRoutes(deps));')),
      /has await before app\.route\(\.\.\.\) external mount in mountAuthModuleRoutes/,
    ],
    [
      "conditional external mount after top-level return (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace(
          'app.route("/", createAuthRoutes(deps));\n  registerGetMeRoute(app);',
          'registerGetMeRoute(app);\n  return;\n  if (deps.otp) { app.route("/", createAuthRoutes(deps)); }')),
      /has return before conditional app\.route\(\.\.\.\) external mount in mountAuthModuleRoutes/,
    ],
    [
      "return inside conditional block before external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (deps.otp) { return; app.route("/", createAuthRoutes(deps)); }')),
      /has return before app\.route\(\.\.\.\) external mount inside its conditional block in mountAuthModuleRoutes/,
    ],
    [
      "throw inside conditional block before external mount (gate 8267354533 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps));',
          'if (deps.otp) { throw new Error("unreachable"); app.route("/", createAuthRoutes(deps)); }')),
      /has throw before app\.route\(\.\.\.\) external mount inside its conditional block in mountAuthModuleRoutes/,
    ],
    [
      "aliased register import (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src
          .replace("import { registerGetMeRoute }", "import { registerGetMeRoute as registerMe }")
          .replace("registerGetMeRoute(app);", "registerMe(app);")),
      /aliased or string-named; only the identity register specifier/,
    ],
    [
      "type-only register import (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace("import { registerGetMeRoute }", "import type { registerGetMeRoute }")),
      /imports a register function type-only .* a type import registers nothing/,
    ],
    [
      "register imported from the wrong route file (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/billing/hono-routes/index.ts",
        (src) => src.replace('"./list-invoices.route.js"', '"./get-invoice.route.js"')),
      /unregistered route declaration refused: .*does not identity-import and call registerListInvoicesRoute|imports and calls registerListInvoicesRoute from \.\/get-invoice\.route\.js, but that route file does not export registerListInvoicesRoute/,
    ],
    [
      "register function not exported from route file (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace("export function registerGetMeRoute", "function registerGetMeRoute")),
      /unregistered route declaration refused: .*does not export registerGetMeRoute as a runtime symbol/,
    ],
    [
      "app.openapi nested inside register function (gate 8266430219 F-01)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace("app.openapi(route, () => undefined);", "{ app.openapi(route, () => undefined); }")),
      /registers it via app\.openapi only in a nested or conditional statement inside registerGetMeRoute/,
    ],
    [
      "two createRoute declarations in one route file, both registered (gate 8266430219 F-02)",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src.replace(
          "app.openapi(route, () => undefined);",
          "app.openapi(route, () => undefined);\n  app.openapi(otherRoute, () => undefined);",
        )}export const otherRoute = createRoute({ method: "post", path: "/auth/other", operationId: "postOther" });\n`),
      /route shape refused: .* declares 2 createRoute declarations; exactly one createRoute declaration per \*\.route\.ts/,
    ],
    [
      "locally defined register helper delegation",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => `${src}\nfunction registerAdminRoute(router: any): void { router.get("/admin", handler); }\n`),
      /registers routes outside canonical/,
    ],
    [
      "template interpolation app registration",
      (root) => mutate(root, "src/modules/auth/hono-routes/index.ts",
        (src) => src.replace('app.route("/", createAuthRoutes(deps))',
          'const label = `${app.get("/admin", handler)}`; app.route("/", createAuthRoutes(deps))')),
      /template interpolation/,
    ],
    [
      "spaceless external mount re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export{mountReportsRoutes as mountAuthModuleRoutes}from"../reports/index.js";\n'),
      /re-exports values from/,
    ],
    [
      "import-then-export mount alias",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'import { mountReportsRoutes as mountAuthModuleRoutes } from "../reports/index.js";\nexport { mountAuthModuleRoutes };\n'),
      /binds the mount name/,
    ],
    [
      "identity-violating local mount re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export { foo as mountAuthModuleRoutes } from "./hono-routes/index.js";\n'),
      /identity mount specifier/,
    ],
    [
      "type-only local mount re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export type { mountAuthModuleRoutes } from "./hono-routes/index.js";\n'),
      /missing mount export/,
    ],
    [
      "generic import aliased to mount in local export list",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'import { attachRoutes } from "../reports/index.js";\nexport { attachRoutes as mountAuthModuleRoutes };\n'),
      /binds the mount name/,
    ],
    [
      "local function aliased to mount in local export list",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const attachRoutes = () => {};\nexport { attachRoutes as mountAuthModuleRoutes };\n'),
      /binds the mount name/,
    ],
    [
      "undeclared local identity mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export { mountAuthModuleRoutes };\n'),
      /binds the mount name/,
    ],
    [
      "value named type aliased to mount in local export list",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const type = () => {};\nexport { type as mountAuthModuleRoutes };\n'),
      /binds the mount name/,
    ],
    [
      "spaceless local mount alias beside identity re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const attachRoutes = () => {};\nexport { mountAuthModuleRoutes } from "./hono-routes/index.js";\nexport{attachRoutes as mountAdminRoutes};\n'),
      /binds the mount name/,
    ],
    [
      "comment-separated local mount alias",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const attachRoutes = () => {};\nexport/*c*/{attachRoutes/*c*/as/*c*/mountAuthModuleRoutes};\n'),
      /binds the mount name/,
    ],
    [
      "string-named mount export beside identity re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const attachRoutes = () => {};\nexport { mountAuthModuleRoutes } from "./hono-routes/index.js";\nexport { attachRoutes as "mountAdminRoutes" };\n'),
      /string-named export/,
    ],
    [
      "string-named default export beside identity re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const attachRoutes = () => {};\nexport { mountAuthModuleRoutes } from "./hono-routes/index.js";\nexport { attachRoutes as "default" };\n'),
      /string-named export/,
    ],
    [
      "brace in comment inside external mount re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export { attachRoutes as mountAuthModuleRoutes /*}*/ } from "../reports/index.js";\n'),
      /re-exports values from/,
    ],
    [
      "comment-glued as in mount re-export alias",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export { attachRoutes/*c*/as/*c*/mountAuthModuleRoutes } from "./hono-routes/index.js";\n'),
      /identity mount specifier/,
    ],
    [
      "destructured second mount beside identity re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const attachRoutes = () => {};\nexport { mountAuthModuleRoutes } from "./hono-routes/index.js";\nexport const { attachRoutes: mountAdminRoutes } = { attachRoutes };\n'),
      /binds the mount name/,
    ],
    [
      "generator second mount beside identity re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export { mountAuthModuleRoutes } from "./hono-routes/index.js";\nexport function* mountAdminRoutes() {}\n'),
      /binds the mount name/,
    ],
    [
      "multi-declarator second mount beside identity re-export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'const attachRoutes = () => {};\nexport { mountAuthModuleRoutes } from "./hono-routes/index.js";\nexport const x = 1, mountAdminRoutes = attachRoutes;\n'),
      /binds the mount name/,
    ],
    [
      "stray helper code file in route tree",
      (root) => writeFileSync(
        join(root, "src/modules/auth/hono-routes/helper.ts"),
        'export const mountAdmin = (app: any) => app.route("/admin", createAdminRoutes());\n',
      ),
      /stray route tree entry refused/,
    ],
    [
      "registry mutation after declaration",
      (root) => mutate(root, "src/modules/index.ts",
        (src) => `${src}\nmoduleMounts.push({ name: "admin", mount: mountAuthModuleRoutes });\n`),
      /mentions moduleMounts 2 times/,
    ],
    [
      "aliased createRoute import",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `import { createRoute as cr } from "@hono/zod-openapi";\n${src}`),
      /aliases the createRoute import|references createRoute outside/,
    ],
    [
      "createRoute shadowed by a plain const declaration",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace("declare const createRoute", "const createRoute")),
      /references createRoute outside/,
    ],
    [
      "createRoute aliased through a declaration type",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const cr: typeof createRoute;\n`),
      /references createRoute outside/,
    ],
    [
      "ambient createRoute declaration with initializer",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace("=> unknown;", "=> unknown = ((cfg: any) => cfg) as any;")),
      /references createRoute outside/,
    ],
    [
      "ambient createRoute declaration with second declarator",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace("=> unknown;", "=> unknown, hidden: any;")),
      /references createRoute outside/,
    ],
    [
      "exported ambient createRoute declaration",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace("declare const createRoute", "export declare const createRoute")),
      /references createRoute outside/,
    ],
    [
      "duplicate ambient createRoute declaration",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `${src}\ndeclare const createRoute: (cfg: any) => unknown;\n`),
      /references createRoute outside/,
    ],
    [
      "ambient declaration beside named createRoute import",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => `import { createRoute } from "@hono/zod-openapi";\n${src}`),
      /references createRoute outside/,
    ],
    [
      "nested ambient createRoute declaration",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace(/declare const createRoute[\s\S]*?=> unknown;/,
          "declare namespace N {\n  declare const createRoute: (cfg: any) => unknown;\n}")),
      /references createRoute outside/,
    ],
    [
      "createRoute token inside declaration annotation",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace("=> unknown;", "=> typeof createRoute;")),
      /references createRoute outside/,
    ],
    [
      "star mount export",
      (root) => mutate(root, "src/modules/auth/index.ts",
        () => 'export * from "./hono-routes/index.js";\n'),
      /uses a default or star export/,
    ],
    [
      "default mount export spelled with as",
      (root) => mutate(root, "src/modules/auth/index.ts",
        (src) => `${src}export { mountAuthModuleRoutes as default } from "./hono-routes/index.js";\n`),
      /uses a default or star export/,
    ],
    [
      "computed duplicate path key",
      (root) => mutate(root, "src/modules/auth/hono-routes/get-me.route.ts",
        (src) => src.replace('path: "/auth/me"', 'path: "/auth/me", ["path"]: "/admin"')),
      /mentions path 2 times|computed path key/,
    ],
    [
      "non-kebab route filename",
      (root) => renameSync(
        join(root, "src/modules/auth/hono-routes/get-me.route.ts"),
        join(root, "src/modules/auth/hono-routes/Get-Me.route.ts"),
      ),
      /route filename refused: .* is not a kebab-case/,
    ],
  ];

  function mutate(root: string, rel: string, fn: (src: string) => string): void {
    const path = join(root, rel);
    writeFileSync(path, fn(readFileSync(path, "utf8")));
  }

  for (const [name, apply, pattern] of mutations) {
    it(`gate cure refusal exits 2 with zero writes: ${name}`, () => {
      const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
      try {
        const root = join(tmp, "api");
        cpSync(fixture("valid-two-modules"), root, { recursive: true });
        apply(root, tmp);
        const before = snapshot(tmp);
        const r = run(root);
        expect(r.status, r.stdout).toBe(2);
        expect(r.stderr).toMatch(pattern);
        expect(snapshot(tmp)).toBe(before);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });
  }

  it("postfix division and control-flow regex beside real declarations still plan", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
        src.replace(
          'app.route("/", createAuthRoutes(deps))',
          'let count = 4; count ++ / 2; if (count) /ok/.test("x"); app.route("/", createAuthRoutes(deps))',
        ),
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      const plan = planOf(r.stdout);
      expect(plan.inSync).toBe(true);
      // inSync only checks registry actions; assert the external
      // mount itself survived masking, in the inventory.
      expect(
        plan.modules.find((m) => m.name === "auth")?.externalMounts,
      ).toEqual([
        { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
      ]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("whitespace-separated mount and module-root local route still plan", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
        src.replace(
          'app.route("/", createAuthRoutes(deps))',
          'app\n    .route(\n      "/",\n      createAuthRoutes(deps),\n    )',
        ),
      );
      mutate(root, "src/modules/auth/hono-routes/get-me.route.ts", (src) =>
        src.replace('path: "/auth/me"', 'path: "/auth"'),
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      const plan = planOf(r.stdout);
      expect(plan.inSync).toBe(true);
      expect(
        plan.modules.find((m) => m.name === "auth")?.externalMounts,
      ).toEqual([
        { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
      ]);
      expect(
        plan.modules.find((m) => m.name === "auth")?.routes.map((x) => x.path),
      ).toEqual(["/auth"]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("interpolation-shaped text in comments and strings still plans", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
        src.replace(
          'app.route("/", createAuthRoutes(deps))',
          '// Example: ${app.route("/admin", createAuthRoutes(deps))}\n' +
            'const label = "${app.route(\"/admin\")}";\n' +
            'app.route("/", createAuthRoutes(deps))',
        ),
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      const plan = planOf(r.stdout);
      expect(plan.inSync).toBe(true);
      expect(
        plan.modules.find((m) => m.name === "auth")?.externalMounts,
      ).toEqual([
        { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
      ]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("single-quoted local mount re-export still plans in sync", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/index.ts", () =>
        "export { mountAuthModuleRoutes } from './hono-routes/index.js';\n",
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      const plan = planOf(r.stdout);
      expect(plan.inSync).toBe(true);
      expect(plan.modules[0]?.mount).toBe("mountAuthModuleRoutes");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("const-arrow mount exported by identity local list still plans (gate 8265007369 F-02)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
        `${src.replace(
          "export function mountAuthModuleRoutes(app: FixtureApp, deps: unknown): void {",
          "const mountAuthModuleRoutes = (app: FixtureApp, deps: unknown): void => {",
        )}export { mountAuthModuleRoutes };\n`,
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      const plan = planOf(r.stdout);
      expect(plan.inSync).toBe(true);
      expect(plan.modules[0]?.mount).toBe("mountAuthModuleRoutes");
      expect(plan.modules[0]?.externalMounts).toEqual([
        { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
      ]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("non-exported route identity registered via register function still plans (gate 8266430219 F-01)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/get-me.route.ts", (src) =>
        src.replace("export const route =", "const route ="),
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      const plan = planOf(r.stdout);
      expect(plan.inSync).toBe(true);
      expect(plan.modules[0]?.routes.map((x) => x.operationId)).toEqual(["getMe"]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("const-arrow register exported by identity list with returning middleware still plans (gate 8266430219 F-01)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/get-me.route.ts", (src) =>
        src.replace(
          "export function registerGetMeRoute(app: FixtureApp): void {\n  app.openapi(route, () => undefined);\n}",
          "const registerGetMeRoute = (app: FixtureApp): void => {\n" +
            '  app.use("/auth/me", () => { return undefined; });\n' +
            "  app.openapi(route, () => undefined);\n" +
            "};\n" +
            "export { registerGetMeRoute };",
        ),
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      expect(planOf(r.stdout).inSync).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("canonical top-level external mount still plans after a nested-arrow return (gate 8267354533 F-01)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
        src.replace(
          'app.route("/", createAuthRoutes(deps));',
          'const ready = () => { return true; }; ready();\n  app.route("/", createAuthRoutes(deps));',
        ),
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      const plan = planOf(r.stdout);
      expect(plan.inSync).toBe(true);
      expect(plan.modules[0]?.externalMounts).toEqual([
        { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
      ]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("deps-conditional external mount plans as conditional with its condition in JSON and text (gate 8267354533 F-01)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
        src.replace(
          'app.route("/", createAuthRoutes(deps));',
          "if (deps.otp && deps.otpRouteOptions) {\n" +
            '    app.route("/", createAuthRoutes(deps));\n  }',
        ),
      );
      const before = snapshot(tmp);
      const json = run(root, ["--json", "--check"]);
      expect(json.status, json.stderr).toBe(0);
      const plan = planOf(json.stdout);
      expect(plan.inSync).toBe(true);
      expect(plan.modules[0]?.externalMounts).toEqual([
        {
          mountPath: "/",
          factory: "createAuthRoutes",
          ownership: "delegated-root",
          conditional: true,
          condition: "deps.otp && deps.otpRouteOptions",
        },
      ]);
      const text = run(root);
      expect(text.status, text.stderr).toBe(0);
      expect(text.stdout).toContain(
        'conditional=true condition="deps.otp && deps.otpRouteOptions"',
      );
      expect(snapshot(tmp)).toBe(before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("second deps-conditional external mount beside canonical mount plans, canonical stays unconditional (gate 8267354533 F-01)", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
        src.replace(
          'app.route("/", createAuthRoutes(deps));',
          'app.route("/", createAuthRoutes(deps));\n' +
            '  if (deps.otp) { app.route("/auth", createOtpRoutes(deps)); }',
        ),
      );
      const before = snapshot(tmp);
      const json = run(root, ["--json", "--check"]);
      expect(json.status, json.stderr).toBe(0);
      const plan = planOf(json.stdout);
      expect(plan.inSync).toBe(true);
      expect(plan.modules[0]?.externalMounts).toEqual([
        { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
        {
          mountPath: "/auth",
          factory: "createOtpRoutes",
          ownership: "owned-prefix",
          conditional: true,
          condition: "deps.otp",
        },
      ]);
      const text = run(root);
      expect(text.status, text.stderr).toBe(0);
      expect(text.stdout).toContain("conditional=false");
      expect(text.stdout).toContain('conditional=true condition="deps.otp"');
      expect(snapshot(tmp)).toBe(before);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("registry entry key order and trailing comma still plan in sync", () => {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      mutate(root, "src/modules/index.ts", (src) =>
        src.replace(
          '{ name: "auth", mount: mountAuthModuleRoutes }',
          '{ mount: mountAuthModuleRoutes, name: "auth", }',
        ),
      );
      const r = run(root, ["--json", "--check"]);
      expect(r.status, r.stderr).toBe(0);
      expect(planOf(r.stdout).inSync).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });


  // F-01 cure (gate 8248052474, khni decision 7 on #420):
  // reason-bearing overrides for out-of-prefix local routes and
  // external mounts, exact target + value + non-empty reason,
  // visible in the plan entry; anything else refuses.
  const localOverride = {
    kind: "local-route",
    module: "auth",
    target: "get getMe",
    value: "/shared/me",
    reason: "shared identity route approved cross-prefix",
  };
  const externalOverride = {
    kind: "external-mount",
    module: "auth",
    target: "createAuthRoutes",
    value: "/shared",
    reason: "auth factory mounts under the shared prefix by design",
  };
  function crossPrefix(root: string): void {
    mutate(root, "src/modules/auth/hono-routes/get-me.route.ts", (src) =>
      src.replace('path: "/auth/me"', 'path: "/shared/me"'),
    );
    mutate(root, "src/modules/auth/hono-routes/index.ts", (src) =>
      src.replace(
        'app.route("/", createAuthRoutes(deps))',
        'app.route("/shared", createAuthRoutes(deps))',
      ),
    );
  }
  function writeOverrides(root: string, overrides: unknown): void {
    writeFileSync(
      join(root, "route-registry.overrides.json"),
      typeof overrides === "string"
        ? overrides
        : `${JSON.stringify({ overrides }, null, 2)}\n`,
    );
  }
  function withTree(fn: (root: string, tmp: string) => void): void {
    const tmp = mkdtempSync(join(tmpdir(), "route-registry-plan-"));
    try {
      const root = join(tmp, "api");
      cpSync(fixture("valid-two-modules"), root, { recursive: true });
      fn(root, tmp);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  it("valid overrides plan cross-prefix route and mount, reason visible in JSON and text", () => {
    withTree((root, tmp) => {
      crossPrefix(root);
      writeOverrides(root, [localOverride, externalOverride]);
      const before = snapshot(tmp);
      const json = run(root, ["--json", "--check"]);
      expect(json.status, json.stderr).toBe(0);
      const auth = planOf(json.stdout).modules.find((m) => m.name === "auth");
      expect(auth?.routes[0]?.override).toEqual({
        target: "get getMe",
        value: "/shared/me",
        reason: "shared identity route approved cross-prefix",
      });
      expect(auth?.externalMounts).toEqual([
        {
          mountPath: "/shared",
          factory: "createAuthRoutes",
          ownership: "override",
          conditional: false,
          override: {
            target: "createAuthRoutes",
            value: "/shared",
            reason: "auth factory mounts under the shared prefix by design",
          },
        },
      ]);
      const text = run(root);
      expect(text.status, text.stderr).toBe(0);
      expect(text.stdout).toContain(
        'override target="get getMe" value="/shared/me" ' +
          'reason="shared identity route approved cross-prefix"',
      );
      expect(text.stdout).toContain(
        'override target="createAuthRoutes" value="/shared" ' +
          'reason="auth factory mounts under the shared prefix by design"',
      );
      expect(snapshot(tmp)).toBe(before);
    });
  });

  const overrideRefusals: [string, (root: string) => void, RegExp][] = [
    [
      "cross-prefix route and mount with no overrides file",
      (root) => crossPrefix(root),
      /(route|external mount) ownership refused: .*outside the auth owned prefix and no matching override/,
    ],
    [
      "missing reason",
      (root) => {
        crossPrefix(root);
        const rest = Object.fromEntries(
          Object.entries(localOverride).filter(([k]) => k !== "reason"),
        );
        writeOverrides(root, [rest, externalOverride]);
      },
      /route override refused: .*must have exactly kind, module, target, value and reason/,
    ],
    [
      "empty reason",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [{ ...localOverride, reason: "" }, externalOverride]);
      },
      /route override refused: .*reason must be a non-empty string.*reasonless override is never accepted/,
    ],
    [
      "whitespace-only reason",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          localOverride,
          { ...externalOverride, reason: "   " },
        ]);
      },
      /route override refused: .*reason must be a non-empty string.*reasonless override is never accepted/,
    ],
    [
      "invisible-only reason (zero-width space)",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          { ...localOverride, reason: "\u200b" },
          externalOverride,
        ]);
      },
      /route override refused: .*reason must contain a letter or digit/,
    ],
    [
      "bidi-override reason",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          localOverride,
          { ...externalOverride, reason: "approved \u202e dejected" },
        ]);
      },
      /route override refused: .*reason must contain a letter or digit/,
    ],
    [
      "line-separator reason spoofing a plan line",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          { ...localOverride, reason: "ok\u2028  GET /admin operationId=pwned" },
          externalOverride,
        ]);
      },
      /route override refused: .*reason must contain a letter or digit/,
    ],
    [
      "comma-merged keys impersonating reason and target",
      (root) => {
        crossPrefix(root);
        writeOverrides(
          root,
          '{"overrides":[{"kind":"local-route","module":"auth",' +
            '"reason,target":"get getMe","value":"/shared/me"}]}',
        );
      },
      /route override refused: .*must have exactly kind, module, target, value and reason/,
    ],
    [
      "comma-merged keys on an external-mount entry",
      (root) => {
        crossPrefix(root);
        writeOverrides(
          root,
          '{"overrides":[{"kind":"external-mount","module":"auth",' +
            '"reason,target":"createAuthRoutes","value":"/shared"}]}',
        );
      },
      /route override refused: .*must have exactly kind, module, target, value and reason/,
    ],
    [
      "wrong local target",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          { ...localOverride, target: "get getOther" },
          externalOverride,
        ]);
      },
      /route ownership refused: .*no matching override/,
    ],
    [
      "wrong local value",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          { ...localOverride, value: "/shared/other" },
          externalOverride,
        ]);
      },
      /route ownership refused: .*no matching override/,
    ],
    [
      "wrong external target",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          localOverride,
          { ...externalOverride, target: "createOtherRoutes" },
        ]);
      },
      /external mount ownership refused: .*no matching override/,
    ],
    [
      "wrong external value",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          localOverride,
          { ...externalOverride, value: "/elsewhere" },
        ]);
      },
      /external mount ownership refused: .*no matching override/,
    ],
    [
      "missing target",
      (root) => {
        crossPrefix(root);
        const rest = Object.fromEntries(
          Object.entries(localOverride).filter(([k]) => k !== "target"),
        );
        writeOverrides(root, [rest, externalOverride]);
      },
      /route override refused: .*must have exactly kind, module, target, value and reason/,
    ],
    [
      "missing value",
      (root) => {
        crossPrefix(root);
        const rest = Object.fromEntries(
          Object.entries(externalOverride).filter(([k]) => k !== "value"),
        );
        writeOverrides(root, [localOverride, rest]);
      },
      /route override refused: .*must have exactly kind, module, target, value and reason/,
    ],
    [
      "extra key",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          { ...localOverride, approvedBy: "nobody" },
          externalOverride,
        ]);
      },
      /route override refused: .*must have exactly kind, module, target, value and reason/,
    ],
    [
      "malformed JSON",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, "{ overrides: [");
      },
      /route override refused: .*is not valid JSON/,
    ],
    [
      "duplicate reason key hiding a reasonless entry",
      (root) => {
        crossPrefix(root);
        writeOverrides(
          root,
          '{"overrides":[{"kind":"local-route","module":"auth",' +
            '"target":"get getMe","value":"/shared/me","reason":"",' +
            '"reason":"looks fine"}]}',
        );
      },
      /route override refused: .*repeats key "reason"/,
    ],
    [
      "duplicate override entry",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [localOverride, localOverride, externalOverride]);
      },
      /route override refused: .*duplicates entry #1/,
    ],
    [
      "unknown module",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          { ...localOverride, module: "ghost" },
          externalOverride,
        ]);
      },
      /route override refused: .*module "ghost" is not a module in this tree/,
    ],
    [
      "unneeded override inside the owned prefix",
      (root) => {
        writeOverrides(root, [{ ...localOverride, value: "/auth/me" }]);
      },
      /route override refused: .*matches no out-of-prefix route or mount/,
    ],
    [
      "non-kebab override value",
      (root) => {
        crossPrefix(root);
        writeOverrides(root, [
          { ...localOverride, value: "/Shared/me" },
          externalOverride,
        ]);
      },
      /route path refused: .*is not kebab-case or :camelCase/,
    ],
  ];

  for (const [name, apply, pattern] of overrideRefusals) {
    it(`override refusal exits 2 with zero writes: ${name}`, () => {
      withTree((root, tmp) => {
        apply(root);
        const before = snapshot(tmp);
        const r = run(root);
        expect(r.status, r.stdout).toBe(2);
        expect(r.stderr).toMatch(pattern);
        expect(r.stdout).toBe("");
        expect(snapshot(tmp)).toBe(before);
      });
    });
  }

  it("--check exits 1 on registry drift, plan mode still exits 0", () => {
    const root = fixture("drift-registry");
    expect(run(root).status).toBe(0);
    const checked = run(root, ["--check"]);
    expect(checked.status).toBe(1);
    expect(checked.stderr).toMatch(/drift/);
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
    // The real auth mount gates three factories on deps: they
    // inventory as conditional with their exact conditions,
    // never as unconditionally live (gate 8267354533 F-01).
    expect(plan.modules[0]?.externalMounts).toEqual([
      {
        mountPath: "/",
        factory: "createAccountRoutes",
        ownership: "delegated-root",
        conditional: true,
        condition: "deps.reset && deps.identifiers && deps.issuance",
      },
      { mountPath: "/", factory: "createAuthRoutes", ownership: "delegated-root", conditional: false },
      {
        mountPath: "/",
        factory: "createOtpRoutes",
        ownership: "delegated-root",
        conditional: true,
        condition: "deps.otp && deps.otpRouteOptions",
      },
      {
        mountPath: "/",
        factory: "createSignUpRoutes",
        ownership: "delegated-root",
        conditional: true,
        condition: "deps.signUp",
      },
    ]);
  });
});
