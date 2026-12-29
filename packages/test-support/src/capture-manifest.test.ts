import { describe, expect, it } from "vitest"

import {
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
    expect(result.summary).toBe(`capture manifest OK: 2 cells at ${HEAD.slice(0, 8)}`)
  })

  // The validator proves a set is complete and consistent. It never
  // proves an image shows what its name claims: that is the human
  // inspection, and this test exists so no one "improves" it away.
  it("does not claim a cell is satisfied, only that its file is present", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!)]),
      requiredFiles: [required[0]!],
      expectedHead: HEAD,
    })
    expect(result.summary).toContain("cells")
    expect(result.summary).not.toContain("satisfied")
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

  it("fails on an entry captured at a different head", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!), entry(required[1]!, { head: OTHER })]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "wrong-head", file: required[1]!, entryHead: OTHER }])
  })

  it("fails on a duplicate file name", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!), entry(required[0]!), entry(required[1]!)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "duplicate-file", file: required[0]! }])
  })

  it("fails on an empty file", () => {
    const result = validateCaptureManifest({
      manifest: manifest([entry(required[0]!, { bytes: 0 }), entry(required[1]!)]),
      requiredFiles: required,
      expectedHead: HEAD,
    })
    expect(result.failures).toEqual([{ kind: "empty-file", file: required[0]! }])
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
