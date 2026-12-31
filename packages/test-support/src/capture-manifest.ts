/**
 * Capture manifest validation (issue #353).
 *
 * A proof pull request has to show that its capture set covers every cell of
 * the matrix and is honest about where it came from. The matrix is data owned
 * by the surface that renders it: `packages/mobile-ui/src/board/capture-matrix.ts`
 * names every cell `<id>--<state>--<locale>--<theme>.png`, and a pinned copy of
 * that list lives at `scripts/fixtures/capture-manifest/matrix.json`, held to
 * the matrix by a test in that package.
 *
 * What this proves: every required filename is listed once, the manifest and
 * every entry self-report the expected head, and no entry declares an
 * implausible size. What it cannot prove, and must never be read as proving:
 * that a file exists, that its bytes hash to the declared sha256, that it was
 * captured at the declared head, or that the image shows what its name says.
 * Those are inspection and tooling elsewhere; this module reads no files.
 */

export interface CaptureManifestEntry {
  /** Filename only, matching the matrix convention. */
  file: string
  /** Lowercase hex sha256 the entry declares for its bytes. */
  sha256: string
  /** Size in bytes the entry declares. */
  bytes: number
  /** Full 40-character commit the entry declares it was captured at. */
  head: string
}

export interface CaptureManifest {
  /** The commit the manifest declares for the whole set. */
  head: string
  entries: readonly CaptureManifestEntry[]
}

export type CaptureManifestFailure =
  | { kind: "missing-cell"; file: string }
  | { kind: "unexpected-file"; file: string }
  | { kind: "duplicate-file"; file: string }
  | { kind: "wrong-head"; file: string; entryHead: string }
  | { kind: "wrong-manifest-head"; manifestHead: string }
  | { kind: "empty-file"; file: string }
  | { kind: "implausible-size"; file: string; bytes: number }
  | { kind: "malformed-entry"; index: number; reason: string }
  | { kind: "empty-required-list" }
  | { kind: "duplicate-required-cell"; file: string }

export interface CaptureManifestResult {
  ok: boolean
  failures: readonly CaptureManifestFailure[]
  /** One line a pull request can paste, true whether or not it passed. */
  summary: string
}

const SHA256 = /^[0-9a-f]{64}$/
const COMMIT = /^[0-9a-f]{40}$/
/**
 * A capture larger than this is a broken record, not a screenshot.
 *
 * 10 MiB is ~285x the largest capture committed to this repo (36,724 bytes when
 * the bound was set) and sits below the 25 MiB browser-upload path and far below
 * GitHub's 100 MiB block, so a manifest can never declare a size the repository
 * would refuse. It is a plausibility check on a self-reported number, not proof
 * of the bytes: this module reads no files.
 */
export const MAX_PLAUSIBLE_CAPTURE_BYTES = 10_485_760

/**
 * Escapes control characters and the Unicode line separators so a summary stays
 * one line whatever the input says. U+2028 and U+2029 break lines in editors and
 * terminals even though they are not C0 controls, so a filename carrying one
 * would split the "one line" summary without this.
 */
function oneLine(value: string): string {
  return value.replace(
    /[\u0000-\u001f\u007f\u0085\u2028\u2029]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  )
}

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
 * Validates a manifest against the required filenames and the head the proof
 * claims. Pure: it reads no files, so a caller decides what the bytes are and
 * this decides whether the listed set is complete and self-consistent.
 */
export function validateCaptureManifest(input: {
  manifest: CaptureManifest
  requiredFiles: readonly string[]
  expectedHead: string
}): CaptureManifestResult {
  const { manifest, requiredFiles, expectedHead } = input
  const failures: CaptureManifestFailure[] = []
  const seen = new Set<string>()

  if (typeof manifest !== "object" || manifest === null || !Array.isArray(manifest.entries)) {
    return {
      ok: false,
      failures: [{ kind: "malformed-entry", index: -1, reason: "manifest has no entries array" }],
      summary: "capture manifest FAILED: 1 problem(s): manifest has no entries array",
    }
  }

  // The required list is the caller's trusted input, and it is checked as
  // input: an empty list proves nothing, and a repeated name would collapse in
  // the set comparison below while the count kept the array length, so a
  // complete set could be reported over fewer distinct cells than it claims.
  const requiredCells = new Set<string>()
  const repeatedRequired: string[] = []
  for (const file of requiredFiles) {
    if (requiredCells.has(file)) {
      if (!repeatedRequired.includes(file)) repeatedRequired.push(file)
      continue
    }
    requiredCells.add(file)
  }
  if (requiredCells.size === 0) {
    failures.push({ kind: "empty-required-list" })
  }
  for (const file of repeatedRequired) {
    failures.push({ kind: "duplicate-required-cell", file })
  }

  if (!COMMIT.test(expectedHead)) {
    failures.push({ kind: "malformed-entry", index: -1, reason: "expectedHead is not a 40-character commit" })
  }
  if (!COMMIT.test(manifest.head)) {
    failures.push({ kind: "malformed-entry", index: -1, reason: "manifest.head is not a 40-character commit" })
  } else if (manifest.head !== expectedHead) {
    failures.push({ kind: "wrong-manifest-head", manifestHead: manifest.head })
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
    if (!Number.isSafeInteger(entry.bytes)) {
      failures.push({ kind: "malformed-entry", index, reason: "bytes is not a safe integer" })
    } else if (entry.bytes <= 0) {
      failures.push({ kind: "empty-file", file: entry.file })
    } else if (entry.bytes > MAX_PLAUSIBLE_CAPTURE_BYTES) {
      failures.push({ kind: "implausible-size", file: entry.file, bytes: entry.bytes })
    }
  })

  for (const file of requiredCells) {
    if (!seen.has(file)) failures.push({ kind: "missing-cell", file })
  }
  for (const file of seen) {
    if (!requiredCells.has(file)) failures.push({ kind: "unexpected-file", file })
  }

  const ok = failures.length === 0
  const head = oneLine(String(expectedHead)).slice(0, 8)
  const summary = ok
    ? `capture manifest OK: ${requiredCells.size} filenames listed at ${head}`
    : `capture manifest FAILED: ${failures.length} problem(s) at ${head}: ` +
      failures.map(describe).join("; ")
  return { ok, failures, summary }
}

function describe(failure: CaptureManifestFailure): string {
  switch (failure.kind) {
    case "missing-cell":
      return `missing ${oneLine(failure.file)}`
    case "unexpected-file":
      return `unexpected ${oneLine(failure.file)}`
    case "duplicate-file":
      return `duplicate ${oneLine(failure.file)}`
    case "wrong-head":
      return `${oneLine(failure.file)} self-reports ${failure.entryHead.slice(0, 8)}`
    case "wrong-manifest-head":
      return `manifest declares ${failure.manifestHead.slice(0, 8)}`
    case "empty-file":
      return `${oneLine(failure.file)} declares zero bytes`
    case "implausible-size":
      return `${oneLine(failure.file)} declares ${failure.bytes} bytes`
    case "malformed-entry":
      return `entry ${failure.index}: ${failure.reason}`
    case "empty-required-list":
      return "the required list is empty, so nothing is proven"
    case "duplicate-required-cell":
      return `required cell listed twice: ${oneLine(failure.file)}`
  }
}
