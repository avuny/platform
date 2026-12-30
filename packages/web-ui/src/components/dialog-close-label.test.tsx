// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Dialog, DialogContent, DialogFooter, DialogTitle } from "./dialog.js"
import { Sheet, SheetContent, SheetTitle } from "./sheet.js"
import { UiLabelsProvider } from "@avuny/web-ui/providers/ui-labels-provider"

afterEach(cleanup)

/**
 * #1208 + #387: the icon-only close button of the shared dialog and
 * sheet takes its accessible name from the host-supplied `closeLabel`.
 * There is no English fallback: without a provider the primitive throws
 * instead of rendering "Close".
 */
describe("dialog and sheet close label (#1208, #387)", () => {
  const dialog = (
    <Dialog open>
      <DialogContent>
        <DialogTitle>t</DialogTitle>
      </DialogContent>
    </Dialog>
  )
  const sheet = (
    <Sheet open>
      <SheetContent>
        <SheetTitle>t</SheetTitle>
      </SheetContent>
    </Sheet>
  )

  it("throws without a provider instead of falling back to English", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    try {
      expect(() => render(dialog)).toThrow(/UiLabelsProvider is required/)
      expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
    } finally {
      consoleError.mockRestore()
    }
  })

  it("throws on an empty closeLabel instead of falling back to English", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    try {
      expect(() =>
        render(<UiLabelsProvider closeLabel="">{dialog}</UiLabelsProvider>)
      ).toThrow(/closeLabel must be a non-empty/)
    } finally {
      consoleError.mockRestore()
    }
  })

  it("uses the provided label on the dialog", () => {
    render(<UiLabelsProvider closeLabel="إغلاق">{dialog}</UiLabelsProvider>)
    expect(screen.getByRole("button", { name: "إغلاق" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
  })

  it("uses the provided label on the sheet", () => {
    render(<UiLabelsProvider closeLabel="إغلاق">{sheet}</UiLabelsProvider>)
    expect(screen.getByRole("button", { name: "إغلاق" })).toBeTruthy()
  })

  // #387 gate finding 1: the exported DialogFooter close action must
  // follow the host label too, not render a literal English "Close".
  const footer = (
    <Dialog open>
      <DialogFooter showCloseButton />
    </Dialog>
  )

  it("footer close button follows the host label in Arabic", () => {
    render(<UiLabelsProvider closeLabel="إغلاق">{footer}</UiLabelsProvider>)
    expect(screen.getByRole("button", { name: "إغلاق" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
  })

  it("footer close button follows the host label in English", () => {
    render(<UiLabelsProvider closeLabel="Dismiss">{footer}</UiLabelsProvider>)
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
  })

  it("footer close button throws without a provider", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    try {
      expect(() => render(footer)).toThrow(/UiLabelsProvider is required/)
      expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
    } finally {
      consoleError.mockRestore()
    }
  })

  it("footer without a close button needs no provider", () => {
    render(
      <Dialog open>
        <DialogFooter>actions</DialogFooter>
      </Dialog>
    )
    expect(screen.queryByRole("button")).toBeNull()
  })
})
