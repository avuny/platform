/**
 * Capture manifest validation (issue #353).
 *
 * A proof pull request has to show that a capture set is complete and
 * honest about where it came from. The matrix itself is data, owned by
 * the surface that renders it: `packages/mobile-ui/src/board/capture-matrix.ts`
 * names every cell `<id>--<state>--<locale>--<theme>.png`. This module
 * consumes those file names; it never defines a cell and never claims
 * one is satisfied.
 *
 * What it proves: every required file is present once, every entry
 * records the exact head it was captured at, and no entry is empty.
 * What it cannot prove: that an image shows what its name says. That
 * stays a human inspection, and no function here may imply otherwise.
 */

export interface CaptureManifestEntry {
  /** File name only, matching the matrix convention. */
  file: string
  /** Lowercase hex sha256 of the file's bytes. */
  sha256: string
  /** Size in bytes, as the manifest author measured it. */
  bytes: number
  /** Full 40-character commit the capture was taken at. */
  head: string
}

export interface CaptureManifest {
  /** The commit the whole set was captured at. */
  head: string
  entries: readonly CaptureManifestEntry[]
}

export type CaptureManifestFailure =
  | { kind: "missing-cell"; file: string }
  | { kind: "unexpected-file"; file: string }
  | { kind: "duplicate-file"; file: string }
  | { kind: "wrong-head"; file: string; entryHead: string }
  | { kind: "empty-file"; file: string }
  | { kind: "malformed-entry"; index: number; reason: string }

export interface CaptureManifestResult {
  ok: boolean
  failures: readonly CaptureManifestFailure[]
  /** One line a pull request can paste, true whether or not it passed. */
  summary: string
}

const SHA256 = /^[0-9a-f]{64}$/
const COMMIT = /^[0-9a-f]{40}$/

function isEntry(value: unknown): value is CaptureManifestEntry {
  if (typeof value !== "object" || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.file === "string" &&
    typeof entry.sha256 === "string" &&
    typeof entry.bytes === "number" &&
    typeof entry.head === "string"
  )
}

/**
 * Validates a manifest against the required file names and the head the
 * proof claims. Pure: it reads no files, so a caller decides what the
 * bytes are and this decides whether the set is complete and consistent.
 */
export function validateCaptureManifest(input: {
  manifest: CaptureManifest
  requiredFiles: readonly string[]
  expectedHead: string
}): CaptureManifestResult {
  const { manifest, requiredFiles, expectedHead } = input
  const failures: CaptureManifestFailure[] = []
  const seen = new Set<string>()

  if (!COMMIT.test(expectedHead)) {
    failures.push({ kind: "malformed-entry", index: -1, reason: "expectedHead is not a 40-character commit" })
  }
  if (!COMMIT.test(manifest.head)) {
    failures.push({ kind: "malformed-entry", index: -1, reason: "manifest.head is not a 40-character commit" })
  }

  manifest.entries.forEach((entry, index) => {
    if (!isEntry(entry)) {
      failures.push({ kind: "malformed-entry", index, reason: "entry is not a capture record" })
      return
    }
    if (!SHA256.test(entry.sha256)) {
      failures.push({ kind: "malformed-entry", index, reason: "sha256 is not lowercase hex" })
    }
    if (!COMMIT.test(entry.head)) {
      failures.push({ kind: "malformed-entry", index, reason: "head is not a 40-character commit" })
      return
    }
    if (seen.has(entry.file)) {
      failures.push({ kind: "duplicate-file", file: entry.file })
      return
    }
    seen.add(entry.file)
    if (entry.head !== expectedHead) {
      failures.push({ kind: "wrong-head", file: entry.file, entryHead: entry.head })
    }
    if (entry.bytes <= 0) {
      failures.push({ kind: "empty-file", file: entry.file })
    }
  })

  for (const file of requiredFiles) {
    if (!seen.has(file)) failures.push({ kind: "missing-cell", file })
  }
  const required = new Set(requiredFiles)
  for (const file of seen) {
    if (!required.has(file)) failures.push({ kind: "unexpected-file", file })
  }

  const ok = failures.length === 0
  const summary = ok
    ? `capture manifest OK: ${requiredFiles.length} cells at ${expectedHead.slice(0, 8)}`
    : `capture manifest FAILED: ${failures.length} problem(s) at ${expectedHead.slice(0, 8)}: ` +
      failures.map(describe).join("; ")
  return { ok, failures, summary }
}

function describe(failure: CaptureManifestFailure): string {
  switch (failure.kind) {
    case "missing-cell":
      return `missing ${failure.file}`
    case "unexpected-file":
      return `unexpected ${failure.file}`
    case "duplicate-file":
      return `duplicate ${failure.file}`
    case "wrong-head":
      return `${failure.file} from ${failure.entryHead.slice(0, 8)}`
    case "empty-file":
      return `${failure.file} is empty`
    case "malformed-entry":
      return `entry ${failure.index}: ${failure.reason}`
  }
}
