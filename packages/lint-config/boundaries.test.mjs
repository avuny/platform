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
import { LEVEL, apps, appsFor, features, featuresFor, mobileUi, webUi } from "./boundaries.mjs";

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
      "@avuny/api-client/errors",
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

// Issue #164: the features preset was never probed, the
// "@avuny/*-api-client" pattern never matched the universal kit
// "@avuny/api-client", the in-host generated client (src/api/**)
// was reachable relatively from any feature file, and dynamic
// import() bypassed every import ban. Kit entries stay legal in
// features/apps (sign-in-form, api-mutator); only the generated
// client is confined to *-api.ts.
test("features: generated client confined to *-api.ts, kit allowed", () => {
  for (const bannedImport of [
    "@avuny/erp-api-client",
    "../../api/index.js",
    "react-native",
    "@avuny/web-ui/blocks/sign-in",
  ]) {
    const messages = probe(features, "src/auth/probe.ts", importOf(bannedImport));
    assert.ok(
      banned(messages, bannedImport),
      `features must ban ${bannedImport} outside *-api.ts, got ${JSON.stringify(messages)}`,
    );
  }
  for (const [filename, allowedImport] of [
    ["src/auth/probe.ts", "@avuny/api-client/form"],
    ["src/auth/probe.ts", "@avuny/api-client/errors"],
    ["src/auth/auth-api.ts", "../../api/index.js"],
    ["src/auth/auth-api.ts", "@avuny/erp-api-client"],
  ]) {
    const messages = probe(features, filename, importOf(allowedImport));
    assert.equal(
      messages.filter(
        (m) => m.ruleId === "@typescript-eslint/no-restricted-imports",
      ).length,
      0,
      `features ${filename} may import ${allowedImport}, got ${JSON.stringify(messages)}`,
    );
  }
});

test("features/ui: dynamic import() cannot bypass boundary bans", () => {
  for (const [preset, filename] of [
    [features, "src/auth/probe.ts"],
    [webUi, "src/blocks/probe.tsx"],
    [mobileUi, "src/pages/probe.tsx"],
  ]) {
    const messages = probe(
      preset,
      filename,
      'export const load = () => import("../../api/index.js");\n',
    );
    assert.ok(
      messages.some(
        (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
      ),
      `${filename} dynamic generated-client import must fail, got ${JSON.stringify(messages)}`,
    );
  }
});

test("apps: kit entries allowed for host composition", () => {
  const messages = probe(apps, "src/lib/probe.ts", importOf("@avuny/api-client/mutator"));
  assert.equal(
    messages.filter(
      (m) => m.ruleId === "@typescript-eslint/no-restricted-imports",
    ).length,
    0,
    `apps may import @avuny/api-client/mutator, got ${JSON.stringify(messages)}`,
  );
});

// Issue #164 host wiring: erp/web spreads appsFor + featuresFor
// (prefix src/features) after the root config. The cross-product
// ban must survive the preset spread, the generated client stays
// confined inside in-host features, and kit entries stay legal.
test("erp/web config: host presets wired, cross-product ban survives", async () => {
  const eslint = new ESLint({
    cwd: fileURLToPath(new URL("../../products/erp/web/", import.meta.url)),
    overrideConfigFile: fileURLToPath(
      new URL("../../products/erp/web/eslint.config.js", import.meta.url),
    ),
  });
  const lint = async (rel, source) => {
    const [result] = await eslint.lintText(source, {
      filePath: fileURLToPath(
        new URL(`../../products/erp/web/${rel}`, import.meta.url),
      ),
    });
    return result.messages;
  };
  for (const [rel, bannedImport] of [
    ["src/routes/probe.ts", "@avuny/workout-contracts"],
    ["src/routes/probe.ts", "@avuny/web-ui/components/button"],
    ["src/features/auth-module/probe.ts", "../../api/index.js"],
    ["src/features/auth-module/probe.ts", "@avuny/workout-db"],
    ["src/features/auth-module/probe.ts", "react-native"],
  ]) {
    const messages = await lint(rel, importOf(bannedImport));
    assert.ok(
      banned(messages, bannedImport),
      `erp/web ${rel} must ban ${bannedImport}, got ${JSON.stringify(messages)}`,
    );
  }
  for (const [rel, allowedImport] of [
    ["src/features/auth-module/auth-api.ts", "../../api/index.js"],
    ["src/features/auth-module/sign-in.test.ts", "../../api/index.js"],
    ["src/features/auth-module/probe.tsx", "@avuny/api-client/form"],
    ["src/features/auth-module/probe.tsx", "@avuny/web-ui/blocks/form/form-shell"],
    ["src/lib/probe.ts", "@avuny/api-client/mutator"],
  ]) {
    const messages = await lint(rel, importOf(allowedImport));
    assert.equal(
      messages.filter(
        (m) => m.ruleId === "@typescript-eslint/no-restricted-imports",
      ).length,
      0,
      `erp/web ${rel} may import ${allowedImport}, got ${JSON.stringify(messages)}`,
    );
  }
  const dynamic = await lint(
    "src/routes/probe.ts",
    'export const load = () => import("@avuny/workout-db");\n',
  );
  assert.ok(
    dynamic.some(
      (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
    ),
    `erp/web dynamic cross-product import must fail, got ${JSON.stringify(dynamic)}`,
  );
});

// Gate F3 (PR #179): erp/mobile spreads appsFor + featuresFor
// (prefix src/features) after the root config, mirroring erp/web
// with the inverse platform ban. The generated client stays
// confined to *-api.ts in the mobile host, the cross-product ban
// survives the preset spread, and kit entries stay legal.
test("erp/mobile config: host presets wired, generated client confined", async () => {
  const eslint = new ESLint({
    cwd: fileURLToPath(new URL("../../products/erp/mobile/", import.meta.url)),
    overrideConfigFile: fileURLToPath(
      new URL("../../products/erp/mobile/eslint.config.js", import.meta.url),
    ),
  });
  const lint = async (rel, source) => {
    const [result] = await eslint.lintText(source, {
      filePath: fileURLToPath(
        new URL(`../../products/erp/mobile/${rel}`, import.meta.url),
      ),
    });
    return result.messages;
  };
  for (const [rel, bannedImport] of [
    ["src/features/auth-module/probe-screen.tsx", "../../api/index.js"],
    ["src/features/auth-module/probe.ts", "@avuny/workout-db"],
    ["src/features/auth-module/probe.ts", "react-dom"],
    ["src/features/auth-module/probe.ts", "@avuny/web-ui/blocks/sign-in"],
    ["src/routes/probe.ts", "@avuny/workout-contracts"],
    ["src/routes/probe.ts", "@avuny/mobile-ui/components/button"],
  ]) {
    const messages = await lint(rel, importOf(bannedImport));
    assert.ok(
      banned(messages, bannedImport),
      `erp/mobile ${rel} must ban ${bannedImport}, got ${JSON.stringify(messages)}`,
    );
  }
  for (const [rel, allowedImport] of [
    ["src/features/auth-module/auth-api.ts", "../../api/index.js"],
    ["src/features/auth-module/sign-in.test.ts", "../../api/index.js"],
    ["src/features/auth-module/probe.tsx", "@avuny/api-client/errors"],
    ["src/features/auth-module/probe.tsx", "@avuny/mobile-ui/blocks/sign-in"],
    ["src/features/auth-module/probe.tsx", "react-native"],
    ["src/lib/probe.ts", "@avuny/api-client/mutator"],
  ]) {
    const messages = await lint(rel, importOf(allowedImport));
    assert.equal(
      messages.filter(
        (m) => m.ruleId === "@typescript-eslint/no-restricted-imports",
      ).length,
      0,
      `erp/mobile ${rel} may import ${allowedImport}, got ${JSON.stringify(messages)}`,
    );
  }
  const dynamic = await lint(
    "src/features/auth-module/probe.ts",
    'export const load = () => import("../../api/index.js");\n',
  );
  assert.ok(
    dynamic.some(
      (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
    ),
    `erp/mobile dynamic generated-client import must fail, got ${JSON.stringify(dynamic)}`,
  );
});

// Issue #164 root config: products are workspace-derived and
// relative specifiers are resolved, so ../../../workout/... and
// dynamic import() cannot slip past the specifier patterns.
test("root config: relative escape + dynamic cross-product banned", async () => {
  const eslint = new ESLint({
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    overrideConfigFile: fileURLToPath(
      new URL("../../eslint.config.mjs", import.meta.url),
    ),
  });
  const lint = async (rel, source) => {
    const [result] = await eslint.lintText(source, {
      filePath: fileURLToPath(new URL(`../../${rel}`, import.meta.url)),
    });
    return result.messages;
  };
  for (const [rel, source] of [
    ["products/erp/web/src/probe.ts", importOf("../../../workout/web/src/probe.js")],
    ["products/erp/web/src/probe.ts", 'export const load = () => import("../../../workout/web/src/probe.js");\n'],
    ["packages/utils/src/probe.ts", importOf("../../../products/erp/web/src/probe.js")],
    ["scripts/probe.mjs", importOf("../packages/utils/src/probe.js")],
    // External review 8091997037: unresolved dynamic sources fail.
    ["products/erp/web/src/probe.ts", "export const load = (target) => import(target);\n"],
    ["products/erp/web/src/probe.ts", "export const load = (name) => import(`./${name}.js`);\n"],
  ]) {
    const messages = await lint(rel, source);
    assert.ok(
      messages.some(
        (m) => m.ruleId === "boundaries/no-relative-escape" && m.severity === 2,
      ),
      `${rel} relative escape must fail, got ${JSON.stringify(messages)}`,
    );
  }
  const legal = await lint(
    "products/erp/web/src/features/auth-module/probe.ts",
    importOf("../../lib/session.js"),
  );
  assert.equal(
    legal.filter((m) => m.ruleId === "boundaries/no-relative-escape").length,
    0,
    `in-host relative import must pass, got ${JSON.stringify(legal)}`,
  );
});

test("appsFor/featuresFor: otherProducts folds cross ban into preset", () => {
  const host = appsFor({ otherProducts: ["workout"] });
  assert.ok(banned(probe(host, "src/probe.ts", importOf("@avuny/workout-db")), "@avuny/workout-db"));
  const inHost = featuresFor({ prefix: "src/features", otherProducts: ["workout"] });
  assert.ok(
    banned(
      probe(inHost, "src/features/auth/probe.ts", importOf("../../api/index.js")),
      "../../api/index.js",
    ),
  );
});

// Px option B (#164, delta 138): raw px banned in CSS style
// objects only; Tailwind arbitrary values untouched.
test("px option B: raw px style object red, Tailwind arbitrary green", async () => {
  const eslint = new ESLint({
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    overrideConfigFile: fileURLToPath(
      new URL("../../eslint.config.mjs", import.meta.url),
    ),
  });
  const lint = async (rel, source) => {
    const [result] = await eslint.lintText(source, {
      filePath: fileURLToPath(new URL(`../../${rel}`, import.meta.url)),
    });
    return result.messages;
  };
  const red = await lint(
    "packages/web-ui/src/blocks/probe.tsx",
    'export const probe = <div style={{ width: "16px" }} />;\n',
  );
  assert.ok(
    red.some((m) => m.ruleId === "no-restricted-syntax" && m.severity === 2 && m.message.includes("Raw px")),
    `raw px style object must fail, got ${JSON.stringify(red)}`,
  );
  const redTs = await lint(
    "packages/utils/src/probe.ts",
    'export const style = { marginTop: "-4px" };\n',
  );
  assert.ok(
    redTs.some((m) => m.ruleId === "no-restricted-syntax" && m.message.includes("Raw px")),
    `raw px style object in .ts must fail, got ${JSON.stringify(redTs)}`,
  );
  const green = await lint(
    "packages/web-ui/src/blocks/probe.tsx",
    'export const probe = <div className="w-[16px] h-[1px]" />;\n',
  );
  assert.equal(
    green.filter((m) => m.message.includes("Raw px")).length,
    0,
    `Tailwind arbitrary px must pass, got ${JSON.stringify(green)}`,
  );
  // External review 8091997037: non-CSS data is not a style object
  // (green), template style values are (red).
  const data = await lint(
    "packages/utils/src/probe.ts",
    'export const config = { viewport: "16px" };\n',
  );
  assert.equal(
    data.filter((m) => m.message.includes("Raw px")).length,
    0,
    `non-CSS px data must pass, got ${JSON.stringify(data)}`,
  );
  for (const source of [
    "export const style = { width: `16px` };\n",
    "export const style = (n) => ({ width: `${n}px` });\n",
  ]) {
    const messages = await lint("packages/utils/src/probe.ts", source);
    assert.ok(
      messages.some((m) => m.ruleId === "no-restricted-syntax" && m.message.includes("Raw px")),
      `template px style ${source.trim()} must fail, got ${JSON.stringify(messages)}`,
    );
  }
});

// PR #206 external reviews (8091220639, 6513988612): preset
// no-restricted-syntax entries replaced the root raw-value entry,
// so hex/fontSize/px passed in ui lib/components, host .ts and
// feature .ts; dynamic import() also escaped via query/router/
// cross-UI families, a bare `api` segment and template literals.
test("raw values stay banned under every preset entry", async () => {
  const cases = [
    ["packages/web-ui", "src/lib/probe.ts", 'export const c = "#ff0000";\n'],
    ["packages/web-ui", "src/components/probe.tsx", 'export const s = { fontSize: "16px" };\n'],
    ["packages/mobile-ui", "src/components/probe.tsx", 'export const c = "#ff0000";\n'],
    ["products/erp/web", "src/lib/probe.ts", 'export const c = "#ff0000";\n'],
    ["products/erp/web", "src/features/probe.ts", 'export const s = { width: "16px" };\n'],
  ];
  for (const [pkg, rel, source] of cases) {
    const eslint = new ESLint({
      cwd: fileURLToPath(new URL(`../../${pkg}/`, import.meta.url)),
      overrideConfigFile: fileURLToPath(
        new URL(`../../${pkg}/eslint.config.js`, import.meta.url),
      ),
    });
    const [result] = await eslint.lintText(source, {
      filePath: fileURLToPath(new URL(`../../${pkg}/${rel}`, import.meta.url)),
    });
    assert.ok(
      result.messages.some(
        (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
      ),
      `${pkg}/${rel} raw value must fail, got ${JSON.stringify(result.messages)}`,
    );
  }
});

test("dynamic import(): query/router/cross-UI/api/template/non-literal banned", () => {
  const dyn = (name) => `export const load = () => import("${name}");\n`;
  for (const [preset, filename, source] of [
    [webUi, "src/blocks/probe.tsx", dyn("@tanstack/react-query")],
    [webUi, "src/blocks/probe.tsx", dyn("@tanstack/react-router")],
    [webUi, "src/blocks/probe.tsx", dyn("@avuny/mobile-ui/blocks/sign-in")],
    [mobileUi, "src/blocks/probe.tsx", dyn("@avuny/web-ui/blocks/sign-in")],
    [features, "src/auth/probe.ts", dyn("../../api")],
    [features, "src/auth/probe.ts", "export const load = () => import(`../../api/index.js`);\n"],
    [features, "src/auth/probe.ts", "export const load = (name) => import(name);\n"],
    [webUi, "src/lib/probe.ts", "export const load = (name) => import(name);\n"],
  ]) {
    const messages = probe(preset, filename, source);
    assert.ok(
      messages.some(
        (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
      ),
      `${filename} ${source.trim()} must fail, got ${JSON.stringify(messages)}`,
    );
  }
  // Hosts keep lazy dynamic import of allowed modules.
  const host = appsFor({ otherProducts: ["workout"] });
  const allowed = probe(host, "src/routes/probe.ts", dyn("./lazy-route.js"));
  assert.equal(
    allowed.filter((m) => m.ruleId === "no-restricted-syntax").length,
    0,
    `host lazy import must pass, got ${JSON.stringify(allowed)}`,
  );
  const crossTemplate = probe(
    host,
    "src/routes/probe.ts",
    "export const load = () => import(`@avuny/workout-db`);\n",
  );
  assert.ok(
    crossTemplate.some(
      (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
    ),
    `host template cross-product import must fail, got ${JSON.stringify(crossTemplate)}`,
  );
  // External review 8091997037: a variable/interpolated host source
  // cannot be boundary-checked and must fail, literal lazy stays.
  for (const source of [
    "export const load = (target) => import(target);\n",
    "export const load = (name) => import(`./${name}.js`);\n",
  ]) {
    const messages = probe(host, "src/routes/probe.ts", source);
    assert.ok(
      messages.some(
        (m) => m.ruleId === "no-restricted-syntax" && m.severity === 2,
      ),
      `host ${source.trim()} must fail, got ${JSON.stringify(messages)}`,
    );
  }
});
