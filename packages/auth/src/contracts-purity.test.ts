// Probe for D-0004: @avuny/auth/contracts stays client-safe.
// Lints synthetic code through the real root ESLint config with the
// contracts file path, proving a server import fails and the
// allowed zod/errors imports pass.
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const repoRoot = new URL("../../../", import.meta.url).pathname;

async function lintContracts(code: string) {
  const eslint = new ESLint({
    cwd: repoRoot,
    overrideConfigFile: `${repoRoot}eslint.config.mjs`,
  });
  const [result] = await eslint.lintText(code, {
    filePath: `${repoRoot}packages/auth/src/contracts.ts`,
  });
  return result.messages.filter((m) => m.ruleId === "no-restricted-imports");
}

describe("auth/contracts purity (D-0004)", () => {
  it("rejects importing server code into contracts", async () => {
    for (const source of [
      "./service.js",
      "./crypto/password.js",
      "./drizzle/index.js",
      "./hono.js",
      "./ports.js",
      "node:crypto",
      "drizzle-orm",
      "hono",
    ]) {
      const errors = await lintContracts(`import "${source}";\n`);
      expect(errors.length, source).toBeGreaterThan(0);
    }
  });

  it("allows zod and ./errors.js only", async () => {
    const errors = await lintContracts(
      'import { z } from "@avuny/zod";\n' +
        'import { AuthErrorCode } from "./errors.js";\n' +
        "export const probe = { z, AuthErrorCode };\n",
    );
    expect(errors).toEqual([]);
  });
});
