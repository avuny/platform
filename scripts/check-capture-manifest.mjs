#!/usr/bin/env node
/**
 * Capture manifest check (issue #353).
 *
 *   node scripts/check-capture-manifest.mjs <manifest.json> <expected-head>
 *
 * Reads a manifest, validates it against the required cell list given in
 * the same file (`requiredFiles`), and exits non-zero on any problem.
 * The manifest shape is owned by packages/test-support/src/capture-manifest.ts.
 *
 * What this proves: every required capture file is listed once, each
 * entry names the head it was captured at, and none is empty. What it
 * cannot prove: that an image shows what its name says. That is a human
 * inspection at the exact head, and this script must never imply more.
 */
import { readFileSync } from "node:fs"

const [manifestPath, expectedHead] = process.argv.slice(2)
if (!manifestPath || !expectedHead) {
  console.error("usage: check-capture-manifest.mjs <manifest.json> <expected-head>")
  process.exit(2)
}

let raw
try {
  raw = JSON.parse(readFileSync(manifestPath, "utf8"))
} catch (error) {
  console.error(`capture manifest unreadable: ${error.message}`)
  process.exit(2)
}

const requiredFiles = Array.isArray(raw.requiredFiles) ? raw.requiredFiles : []
if (requiredFiles.length === 0) {
  console.error("capture manifest FAILED: no requiredFiles, so nothing is proven")
  process.exit(1)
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
