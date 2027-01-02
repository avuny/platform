// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./sheet.js"
import { UiLabelsProvider } from "@avuny/web-ui/providers/ui-labels-provider"

afterEach(() => {
  cleanup()
  document.documentElement.removeAttribute("dir")
})

/**
 * #419: in Arabic/RTL the sheet title starts at the inline-start (right)
 * edge, so a physically-positioned close button (`right-3`) overlaps the
 * first letters of the title. The close control must sit at the logical
 * inline-end (`end-3`), mirroring Dialog's `end-2`, so RTL places it on
 * the left and LTR is unchanged.
 */
describe("sheet close placement under RTL (#419)", () => {
  it("positions the close button at the logical inline-end, not physical right", () => {
    // #451: SheetContent portals to document.body, so direction must be set
    // on the portal's DOM ancestor (the document element) for the popup to
    // actually render under RTL; a wrapper div is not its ancestor.
    document.documentElement.dir = "rtl"
    render(
      <UiLabelsProvider closeLabel="إغلاق">
        <Sheet open>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>العنوان</SheetTitle>
            </SheetHeader>
          </SheetContent>
        </Sheet>
      </UiLabelsProvider>
    )
    const close = screen.getByRole("button", { name: "إغلاق" })
    // Fixture direction reaches the portalled popup: its DOM ancestor chain
    // ends at the RTL document element, not at any test wrapper.
    expect(close.ownerDocument.documentElement.dir).toBe("rtl")
    expect(document.body.contains(close)).toBe(true)
    expect(close.className).toContain("end-3")
    expect(close.className).not.toContain("right-3")
  })
})
