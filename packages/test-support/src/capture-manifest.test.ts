import { describe, expect, it } from "vitest"

import {
  MAX_PLAUSIBLE_CAPTURE_BYTES,
  type CaptureManifest,
  validateCaptureManifest,
} from "./capture-manifest.js"

const HEAD = "a".repeat(40)
const OTHER = "b".repeat(40)
const SHA = "c".repeat(64)

const required = [
  "otp-block--default--en--dark.png",
  "otp-block--default--ar--dark.png",
]

function manifest(entries: CaptureManifest["entries"], head = HEAD): CaptureManifest {
  return { head, entries }
}

function entry(file: string, overrides: Partial<{ head: string; bytes: number; sha256: string }> = {}) {
  return { file, sha256: SHA, bytes: 1024, head: HEAD, ...overrides }
}

describe("validateCaptureManifest", () => {
  it("passes a complete set and says so in one line", () => {
    const result = validateCaptureManifest({
      manifest: manifest(required.map((file) => entry(file))),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.summary).toBe(`capture manifest OK: 2 filenames listed at ${HEAD.slice(0, 8)}`)
  })

  // This module reads no files: it cannot establish that an image exists,
  // hashes to the declared sha256, was captured at the declared head, or
  // shows what its name says. The wording below is the boundary, and these
  // two assertions exist so it is not widened by a later edit.
  it("claims only that a filename is listed, never that a file exists or is correct", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!)]),
      requiredFiles: [required[0]!],
      expectedHead: HEAD,
    })
    expect(result.summary).toContain("filenames listed")
    expect(result.summary).not.toMatch(/exists|verified|satisfied/)
  })

  it("says an entry self-reports its head rather than proving it", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!, { head: OTHER }), entry(required[1]!)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.summary).toContain("self-reports")
  })

  it("fails on a missing cell", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.ok).toBe(false)
    expect(result.failures).toEqual([{ kind: "missing-cell", file: required[1]! }])
  })

  it("fails on an unexpected file", () => {
    const result = validateCaptureManifest({
      manifest: manifest([...required.map((file) => entry(file)), entry("extra--state--en--dark.png")]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "unexpected-file", file: "extra--state--en--dark.png" }])
  })

  it("fails on an entry that self-reports a different head", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!), entry(required[1]!, { head: OTHER })]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "wrong-head", file: required[1]!, entryHead: OTHER }])
  })

  it("fails when the manifest's own head differs from the expected head", () => {
    const result = validateCaptureManifest({
      manifest: manifest(required.map((file) => entry(file)), OTHER),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "wrong-manifest-head", manifestHead: OTHER }])
  })

  it("fails on a duplicate file name", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!), entry(required[0]!), entry(required[1]!)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "duplicate-file", file: required[0]! }])
  })

  it("fails on an entry declaring zero bytes", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!, { bytes: 0 }), entry(required[1]!)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "empty-file", file: required[0]! }])
  })

  it("fails on an implausible size", () => {
    const result = validateCaptureManifest({
      manifest: manifest([
        entry(required[0]!, { bytes: MAX_PLAUSIBLE_CAPTURE_BYTES + 1 }),
        entry(required[1]!),
      ]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([
      { kind: "implausible-size", file: required[0]!, bytes: MAX_PLAUSIBLE_CAPTURE_BYTES + 1 },
    ])
  })

  it("fails on a malformed entry rather than trusting it", () => {
    const result = validateCaptureManifest({
      manifest: manifest([
        { file: required[0]!, sha256: "not-a-hash", bytes: 10, head: HEAD },
        entry(required[1]!),
      ]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toContainEqual({
      kind: "malformed-entry",
      index: 0,
      reason: "sha256 is not lowercase hex",
    })
  })

  it("fails on a fractional byte count", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!, { bytes: 0.5 }), entry(required[1]!)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([
      { kind: "malformed-entry", index: 0, reason: "bytes is not a safe integer" },
    ])
  })

  it("keeps the summary on one line when a filename carries a newline", () => {
    const nasty = "evil\n--state--en--dark.png"
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!), entry(required[1]!), entry(nasty)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.ok).toBe(false)
    expect(result.summary).not.toContain("\n")
    expect(result.summary).toContain("\\u000a")
  })

  it("returns a structured failure when entries is not an array", () => {
    const result = validateCaptureManifest({
      manifest: { head: HEAD, entries: {} } as unknown as CaptureManifest,
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.ok).toBe(false)
    expect(result.summary).toContain("no entries array")
  })

  it("fails when the required list is empty, instead of reporting a complete set", () => {
    const result = validateCaptureManifest({
      manifest: manifest([]),
      requiredFiles: [],
      expectedHead: HEAD,
    })
    expect(result.ok).toBe(false)
    expect(result.failures).toEqual([{ kind: "empty-required-list" }])
    expect(result.summary).toContain("the required list is empty")
    expect(result.summary).not.toContain("capture manifest OK")
  })

  it("fails when the required list names the same cell twice", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!)]),
      requiredFiles: [required[0]!, required[0]!],
      expectedHead: HEAD,
    })
    expect(result.ok).toBe(false)
    expect(result.failures).toEqual([{ kind: "duplicate-required-cell", file: required[0]! }])
    expect(result.summary).toContain("required cell listed twice")
  })

  it("escapes Unicode line separators, not just C0 controls", () => {
    const nasty = "evil\u2028--default--en--dark.png"
    const result = validateCaptureManifest({
      manifest: manifest([entry(nasty, { bytes: 0 })]),
      requiredFiles: [nasty],
      expectedHead: HEAD,
    })
    expect(result.ok).toBe(false)
    expect(result.summary).not.toContain("\u2028")
    expect(result.summary).toContain("\\u2028")
  })

  it("fails when the expected head is not a commit", () => {
    const result = validateCaptureManifest({
      manifest: manifest(required.map((file) => entry(file))),
      requiredFiles: required,
      expectedHead: "HEAD",
    })
    expect(result.ok).toBe(false)
    expect(result.summary).toContain("expectedHead")
  })
})
