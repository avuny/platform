// Probe test for the frontend boundary presets. Regression guard for
// the PR #34 review finding: flat config replaces a rule's options
// per file group, so a trailing platform-only restrict entry
// silently dropped every uiBase presentational ban. Each preset is
// run through real ESLint; every ban must fire, at error severity,
// in blocks and in pages (pages alone may use feature hooks).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Linter } from "eslint";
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

for (const [name, preset, platformBan] of [
  ["webUi", webUi, "react-native"],
  ["mobileUi", mobileUi, "react-dom"],
]) {
  test(`${name} blocks: presentational + platform bans all fire`, () => {
    for (const bannedImport of [
      "@tanstack/react-query",
      "@avuny/erp-api-client",
      "@tanstack/react-router",
      "@avuny/erp-features",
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
