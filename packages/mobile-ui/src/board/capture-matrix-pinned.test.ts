/**
 * The capture-manifest check (#353) must not take its cell list from the
 * manifest it is checking, or a proof could quietly drop a cell and still
 * pass. It reads a pinned file instead: `scripts/fixtures/capture-manifest/matrix.json`.
 * This test is what keeps that pinned file honest, by failing when it drifts
 * from the matrix it was generated from.
 */
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { captureMatrix } from "./capture-matrix.js"

const here = dirname(fileURLToPath(import.meta.url))
const pinnedPath = join(here, "..", "..", "..", "..", "scripts", "fixtures", "capture-manifest", "matrix.json")

describe("pinned capture matrix for the manifest check", () => {
  it("lists exactly the cells captureMatrix generates, so a proof cannot drop one", () => {
    const pinned = JSON.parse(readFileSync(pinnedPath, "utf8")) as { requiredFiles: string[] }
    const derived = captureMatrix.map((cell) => cell.fileName)
    expect(
      [...pinned.requiredFiles].sort(),
      "regenerate scripts/fixtures/capture-manifest/matrix.json from captureMatrix",
    ).toEqual([...derived].sort())
  })
})
