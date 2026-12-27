import type { OpenAPIHono } from "@hono/zod-openapi";
import {
  mountAuthModuleRoutes,
  type AuthModuleDeps,
} from "./auth/index.js";

/**
 * Module mount registry (issue #174): the composition root mounts
 * modules through this block only, so adding a module is one entry
 * here — manual mounting scattered in app.ts does not scale (books
 * apps/server cleaned). Mount paths are kebab-case, no redundant
 * module prefixes; the guard below refuses duplicate mounts, which
 * would silently override an earlier module's routes.
 */
export interface ModuleMount<Deps> {
  /** Kebab-case module name, matching src/modules/<name>/. */
  name: string;
  mount: (app: OpenAPIHono, deps: Deps) => void;
}

export const moduleMounts = [
  { name: "auth", mount: mountAuthModuleRoutes },
] as const satisfies readonly ModuleMount<AuthModuleDeps>[];

/** Throws on a duplicate or non-kebab mount name. */
export function assertNoMountOverrides(
  mounts: readonly { name: string }[],
): void {
  const seen = new Set<string>();
  for (const { name } of mounts) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
      throw new Error(`module mount name is not kebab-case: ${name}`);
    }
    if (seen.has(name)) {
      throw new Error(`duplicate module mount would override: ${name}`);
    }
    seen.add(name);
  }
}
