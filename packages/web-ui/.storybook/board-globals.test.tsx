import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { applyBoardGlobals, BoardGlobals } from "./board-globals"

// Guard for issue #398: portal overlays (Dialog, Sheet, AlertDialog)
// render into document.body, outside any decorator wrapper. Dark must
// therefore live on document.documentElement — the books host way
// (apps/landing ThemeProvider toggles `dark` on the root element) —
// or portal surfaces resolve the light :root tokens in dark mode.
describe("applyBoardGlobals", () => {
  it("applies dark, lang and dir at the document root for portals", () => {
    const doc = document.implementation.createHTMLDocument("board")
    const portalHost = doc.createElement("div")
    doc.body.append(portalHost)

    applyBoardGlobals(doc, { dark: true, locale: "ar" })

    expect(doc.documentElement.classList.contains("dark")).toBe(true)
    expect(doc.documentElement.lang).toBe("ar")
    expect(doc.documentElement.dir).toBe("rtl")
    // A portal appended to body is inside the dark scope.
    expect(portalHost.closest(".dark")).toBe(doc.documentElement)
  })

  it("removes dark and restores ltr for light English", () => {
    const doc = document.implementation.createHTMLDocument("board")
    applyBoardGlobals(doc, { dark: true, locale: "ar" })

    applyBoardGlobals(doc, { dark: false, locale: "en" })

    expect(doc.documentElement.classList.contains("dark")).toBe(false)
    expect(doc.documentElement.lang).toBe("en")
    expect(doc.documentElement.dir).toBe("ltr")
  })
})

// Wiring pin (advisory P2 on PR #400): the helper tests above stay
// green if the decorator's effect is dropped or its dependencies
// narrowed, and captures cannot fail later. Rendering the wrapper
// the decorator actually uses pins mount + theme/locale switching.
describe("BoardGlobals wiring", () => {
  afterEach(() => {
    cleanup()
    document.documentElement.classList.remove("dark")
    document.documentElement.lang = ""
    document.documentElement.dir = ""
  })

  it("applies dark/ar/rtl at the root on mount and clears it for light/en", () => {
    const { rerender } = render(
      <BoardGlobals dark locale="ar">
        <div>story</div>
      </BoardGlobals>,
    )

    expect(document.documentElement.classList.contains("dark")).toBe(true)
    expect(document.documentElement.lang).toBe("ar")
    expect(document.documentElement.dir).toBe("rtl")

    rerender(
      <BoardGlobals dark={false} locale="en">
        <div>story</div>
      </BoardGlobals>,
    )

    expect(document.documentElement.classList.contains("dark")).toBe(false)
    expect(document.documentElement.lang).toBe("en")
    expect(document.documentElement.dir).toBe("ltr")
  })

  it("restores the prior root state when the last board unmounts", () => {
    document.documentElement.lang = "en"
    document.documentElement.dir = "ltr"
    const { unmount } = render(
      <BoardGlobals dark locale="ar">
        <div>story</div>
      </BoardGlobals>,
    )
    expect(document.documentElement.classList.contains("dark")).toBe(true)
    expect(document.documentElement.lang).toBe("ar")

    unmount()

    expect(document.documentElement.classList.contains("dark")).toBe(false)
    expect(document.documentElement.lang).toBe("en")
    expect(document.documentElement.dir).toBe("ltr")
  })
})
