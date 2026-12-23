// Probe test for the frontend boundary presets. Regression guard for
// the PR #34 review finding: flat config replaces a rule's options
// per file group, so a trailing platform-only restrict entry
// silently dropped every uiBase presentational ban. Each preset is
// run through real ESLint; every ban must fire, at error severity,
// in blocks and in pages (pages alone may use feature hooks).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint, Linter } from "eslint";
import { fileURLToPath } from "node:url";
import { LEVEL, apps, mobileUi, webUi } from "./boundaries.mjs";

const linter = new Linter();
const probe = (preset, filename, source) =>
  linter.verify(source, preset, { filename });
const importOf = (name) => `import value from "${name}";\nexport default value;\n`;
const banned = (messages, name) =>
  messages.some(
    (m) =>
      m.ruleId === "@typescript-eslint/no-restricted-imports" &&
      m.severity === 2 &&
      m.message.includes(`'${name}'`),
  );

test("LEVEL is error from zero (lint gate, no legacy gap)", () => {
  assert.equal(LEVEL, "error");
});

for (const [name, preset, platformBan, otherUi] of [
  ["webUi", webUi, "react-native", "@avuny/mobile-ui/blocks/sign-in"],
  ["mobileUi", mobileUi, "react-dom", "@avuny/web-ui/blocks/sign-in"],
]) {
  test(`${name} blocks: presentational + platform bans all fire`, () => {
    for (const bannedImport of [
      "@tanstack/react-query",
      "@avuny/erp-api-client",
      "@tanstack/react-router",
      "@avuny/erp-features",
      "@avuny/erp-db",
      otherUi,
      platformBan,
    ]) {
      const messages = probe(
        preset,
        "src/blocks/probe.ts",
        importOf(bannedImport),
      );
      assert.ok(
        banned(messages, bannedImport),
        `${name} src/blocks must ban ${bannedImport} at error, got ${JSON.stringify(messages)}`,
      );
    }
  });

  test(`${name} pages: feature hooks allowed, other bans still fire`, () => {
    const allowed = probe(
      preset,
      "src/pages/probe.ts",
      importOf("@avuny/erp-features"),
    );
    assert.equal(
      allowed.filter(
        (m) => m.ruleId === "@typescript-eslint/no-restricted-imports",
      ).length,
      0,
      `${name} src/pages may use feature hooks, got ${JSON.stringify(allowed)}`,
    );
    for (const bannedImport of [
      "@tanstack/react-query",
      "@avuny/erp-api-client",
      "@avuny/erp-db",
      otherUi,
      platformBan,
    ]) {
      const messages = probe(
        preset,
        "src/pages/probe.ts",
        importOf(bannedImport),
      );
      assert.ok(
        banned(messages, bannedImport),
        `${name} src/pages must ban ${bannedImport} at error, got ${JSON.stringify(messages)}`,
      );
    }
  });
}

// Issue #69: hosts consume ui blocks/screens, never primitives.
// The sign-in block export must pass the apps preset while the
// primitive it composes is banned at error severity.
test("apps: mobile-ui blocks allowed, primitives banned", () => {
  const allowed = probe(
    apps,
    "src/probe.ts",
    importOf("@avuny/mobile-ui/blocks/sign-in"),
  );
  assert.equal(
    allowed.filter(
      (m) => m.ruleId === "@typescript-eslint/no-restricted-imports",
    ).length,
    0,
    `apps must allow @avuny/mobile-ui/blocks/sign-in, got ${JSON.stringify(allowed)}`,
  );
  const messages = probe(
    apps,
    "src/probe.ts",
    importOf("@avuny/mobile-ui/components/button"),
  );
  assert.ok(
    banned(messages, "@avuny/mobile-ui/components/button"),
    `apps must ban @avuny/mobile-ui/components/button at error, got ${JSON.stringify(messages)}`,
  );
});

// Issue #66: the presets are wired into the ui packages' own
// eslint configs (spread last after the root config), with the
// src/** patterns anchoring at the package. Proven through the
// real ESLint config resolution for a file inside each package,
// not just the preset arrays above: a cross-platform import and
// a palette class in blocks must both fail at error severity,
// and a legal own-package block import must pass.
for (const [pkg, bannedImport, legalImport] of [
  ["web-ui", "react-native", "@avuny/web-ui/blocks/settings/mode-toggle"],
  ["mobile-ui", "react-dom", "@avuny/mobile-ui/blocks/sign-in"],
]) {
  test(`${pkg} eslint config: preset wired and anchored`, async () => {
    const eslint = new ESLint({
      cwd: fileURLToPath(new URL(`../${pkg}/`, import.meta.url)),
      overrideConfigFile: fileURLToPath(
        new URL(`../${pkg}/eslint.config.js`, import.meta.url),
      ),
    });
    const [bad] = await eslint.lintText(importOf(bannedImport), {
      filePath: fileURLToPath(
        new URL(`../${pkg}/src/blocks/probe.ts`, import.meta.url),
      ),
    });
    assert.ok(
      banned(bad.messages, bannedImport),
      `${pkg} blocks must ban ${bannedImport} via its own config, got ${JSON.stringify(bad.messages)}`,
    );
    const [styled] = await eslint.lintText(
      'export const probe = "bg-red-500";\n',
      {
        filePath: fileURLToPath(
          new URL(`../${pkg}/src/blocks/probe.tsx`, import.meta.url),
        ),
      },
    );
    assert.ok(
      styled.messages.some(
        (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
      ),
      `${pkg} blocks must ban palette classes via its own config, got ${JSON.stringify(styled.messages)}`,
    );
    const [legal] = await eslint.lintText(importOf(legalImport), {
      filePath: fileURLToPath(
        new URL(`../${pkg}/src/blocks/probe.ts`, import.meta.url),
      ),
    });
    assert.equal(
      legal.messages.filter(
        (m) => m.ruleId === "@typescript-eslint/no-restricted-imports",
      ).length,
      0,
      `${pkg} blocks must allow legal own-package import ${legalImport}, got ${JSON.stringify(legal.messages)}`,
    );
  });
}
