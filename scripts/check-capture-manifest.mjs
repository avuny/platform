#!/usr/bin/env node
/**
 * Capture manifest check (issue #353).
 *
 *   node scripts/check-capture-manifest.mjs <manifest.json> <expected-head> [matrix.json]
 *
 * The required cell list never comes from the manifest under test: it comes
 * from a pinned copy of the matrix (`scripts/fixtures/capture-manifest/matrix.json`,
 * default), which a test in `@avuny/mobile-ui` holds to `captureMatrix`. A
 * manifest that declares its own short list is a failure, not a pass.
 *
 * What this proves: every required filename is listed once, the manifest and
 * every entry self-report the expected head, and no entry declares an
 * implausible size. What it cannot prove: that a file exists, that its bytes
 * match the declared sha256, that it was captured at that head, or that the
 * image shows what its name says. Those are inspection and tooling elsewhere.
 */
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const [manifestPath, expectedHead, matrixPath = join(here, "fixtures", "capture-manifest", "matrix.json")] =
  process.argv.slice(2)

if (!manifestPath || !expectedHead) {
  console.error("usage: check-capture-manifest.mjs <manifest.json> <expected-head> [matrix.json]")
  process.exit(2)
}

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch (error) {
    console.error(`${label} unreadable: ${error.message}`)
    process.exit(2)
  }
}

const matrix = readJson(matrixPath, "pinned capture matrix")
const requiredFiles = Array.isArray(matrix.requiredFiles) ? matrix.requiredFiles : []
if (requiredFiles.length === 0) {
  console.error("capture manifest FAILED: the pinned matrix lists no cells, so nothing is proven")
  process.exit(1)
}

const raw = readJson(manifestPath, "capture manifest")

if (Array.isArray(raw.requiredFiles)) {
  const same =
    raw.requiredFiles.length === requiredFiles.length &&
    [...raw.requiredFiles].sort().every((file, index) => file === [...requiredFiles].sort()[index])
  if (!same) {
    console.error(
      "capture manifest FAILED: the manifest declares its own requiredFiles list, which differs from the pinned matrix; the matrix decides, not the manifest",
    )
    process.exit(1)
  }
}

let validateCaptureManifest
try {
  ;({ validateCaptureManifest } = await import("../packages/test-support/dist/capture-manifest.js"))
} catch {
  console.error("capture manifest check needs `pnpm --filter @avuny/test-support build` first")
  process.exit(2)
}

const result = validateCaptureManifest({
  manifest: { head: raw.head, entries: raw.entries ?? [] },
  requiredFiles,
  expectedHead,
})

console.log(result.summary)
process.exit(result.ok ? 0 : 1)
