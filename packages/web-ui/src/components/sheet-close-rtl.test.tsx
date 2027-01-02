// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./sheet.js"
import { UiLabelsProvider } from "@avuny/web-ui/providers/ui-labels-provider"

afterEach(cleanup)

/**
 * #419: in Arabic/RTL the sheet title starts at the inline-start (right)
 * edge, so a physically-positioned close button (`right-3`) overlaps the
 * first letters of the title. The close control must sit at the logical
 * inline-end (`end-3`), mirroring Dialog's `end-2`, so RTL places it on
 * the left and LTR is unchanged.
 */
describe("sheet close placement under RTL (#419)", () => {
  it("positions the close button at the logical inline-end, not physical right", () => {
    render(
      <UiLabelsProvider closeLabel="إغلاق">
        <div dir="rtl">
          <Sheet open>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>العنوان</SheetTitle>
              </SheetHeader>
            </SheetContent>
          </Sheet>
        </div>
      </UiLabelsProvider>
    )
    const close = screen.getByRole("button", { name: "إغلاق" })
    expect(close.className).toContain("end-3")
    expect(close.className).not.toContain("right-3")
  })
})
