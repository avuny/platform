// Run with: node --test products/erp/mobile/e2e-capture/allow-loopback-cleartext.test.mjs
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const script = join(dirname(fileURLToPath(import.meta.url)), "allow-loopback-cleartext.mjs");

const fixture = async (manifest) => {
  const appDir = await mkdtemp(join(tmpdir(), "cleartext-"));
  const mainDir = join(appDir, "android", "app", "src", "main");
  await mkdir(mainDir, { recursive: true });
  await writeFile(join(mainDir, "AndroidManifest.xml"), manifest, "utf8");
  return { appDir, mainDir };
};

test("permits loopback cleartext in the generated tree only", async () => {
  const { appDir, mainDir } = await fixture(
    '<manifest><application android:name=".MainApplication"></application></manifest>',
  );
  await run(process.execPath, [script, appDir]);
  const manifest = await readFile(join(mainDir, "AndroidManifest.xml"), "utf8");
  assert.match(manifest, /android:networkSecurityConfig="@xml\/capture_network_security_config"/);
  const config = await readFile(
    join(mainDir, "res", "xml", "capture_network_security_config.xml"),
    "utf8",
  );
  assert.match(config, /cleartextTrafficPermitted="true"/);
  assert.match(config, />127\.0\.0\.1</);
  assert.match(config, />localhost</);
  assert.doesNotMatch(config, /<base-config/);
});

test("is idempotent on a second run", async () => {
  const { appDir, mainDir } = await fixture("<manifest><application></application></manifest>");
  await run(process.execPath, [script, appDir]);
  await run(process.execPath, [script, appDir]);
  const manifest = await readFile(join(mainDir, "AndroidManifest.xml"), "utf8");
  assert.equal(manifest.match(/capture_network_security_config/g).length, 1);
});

test("fails hard without a generated manifest", async () => {
  const appDir = await mkdtemp(join(tmpdir(), "cleartext-"));
  await assert.rejects(run(process.execPath, [script, appDir]));
});

test("refuses to override an existing network security config", async () => {
  const { appDir } = await fixture(
    '<manifest><application android:networkSecurityConfig="@xml/other"></application></manifest>',
  );
  await assert.rejects(run(process.execPath, [script, appDir]));
});
