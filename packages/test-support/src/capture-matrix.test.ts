import { describe, expect, it } from "vitest"
import {
  CAPTURE_LOCALES,
  CAPTURE_THEMES,
  captureDirection,
  captureFileName,
  captureMatrix,
} from "./capture-matrix.js"

describe("captureMatrix", () => {
  it("covers EN/AR x light/dark exactly once, locale-major", () => {
    expect(captureMatrix()).toEqual([
      { locale: "en", theme: "light", dir: "ltr", label: "en light" },
      { locale: "en", theme: "dark", dir: "ltr", label: "en dark" },
      { locale: "ar", theme: "light", dir: "rtl", label: "ar light" },
      { locale: "ar", theme: "dark", dir: "rtl", label: "ar dark" },
    ])
  })

  it("has no duplicate combination or label", () => {
    const matrix = captureMatrix()
    const keys = matrix.map((entry) => `${entry.locale}/${entry.theme}`)
    expect(new Set(keys).size).toBe(matrix.length)
    expect(new Set(matrix.map((entry) => entry.label)).size).toBe(
      matrix.length,
    )
  })

  it("is built from the exported locale and theme axes", () => {
    expect(CAPTURE_LOCALES).toEqual(["en", "ar"])
    expect(CAPTURE_THEMES).toEqual(["light", "dark"])
    expect(captureMatrix()).toHaveLength(
      CAPTURE_LOCALES.length * CAPTURE_THEMES.length,
    )
  })
})

describe("captureDirection", () => {
  it("maps Arabic to rtl and English to ltr", () => {
    expect(captureDirection("ar")).toBe("rtl")
    expect(captureDirection("en")).toBe("ltr")
  })
})

describe("captureFileName", () => {
  it("names captures <route>-<locale>-<theme>.png", () => {
    for (const entry of captureMatrix()) {
      expect(captureFileName("sign-in", entry)).toBe(
        `sign-in-${entry.locale}-${entry.theme}.png`,
      )
    }
  })
})
