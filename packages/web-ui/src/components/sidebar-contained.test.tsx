// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { UiLabelsProvider } from "../providers/ui-labels-provider.js"
import {
  Sidebar,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "./sidebar.js"

beforeAll(() => {
  // jsdom has no matchMedia, which the shadcn sidebar provider reads.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
})

afterEach(cleanup)

/**
 * #371 (split from PR #362): the desktop panel is viewport-fixed by
 * default; `contained` docks it inside the nearest positioned
 * ancestor so a host layout's panel cannot cover host chrome above
 * it. Sidebar chrome labels come from UiLabels, defaulting to the
 * previous hard-coded English strings.
 */
describe("sidebar contained mode + UiLabels (#371)", () => {
  it("keeps the desktop panel viewport-fixed by default", () => {
    const { container } = render(
      <SidebarProvider>
        <Sidebar>nav</Sidebar>
      </SidebarProvider>
    )
    const panel = container.querySelector('[data-slot="sidebar-container"]')
    expect(panel?.className).toContain("fixed")
    expect(panel?.className).toContain("h-svh")
    expect(panel?.className).not.toContain("absolute")
  })

  it("docks the desktop panel in-flow when contained", () => {
    const { container } = render(
      <SidebarProvider>
        <Sidebar contained>nav</Sidebar>
      </SidebarProvider>
    )
    const panel = container.querySelector('[data-slot="sidebar-container"]')
    expect(panel?.className).toContain("absolute")
    expect(panel?.className).toContain("h-full")
    expect(panel?.className).not.toContain("fixed")
    expect(panel?.className).not.toContain("h-svh")
  })

  it("defaults trigger and rail labels to the previous strings", () => {
    const { container } = render(
      <SidebarProvider>
        <SidebarTrigger />
        <SidebarRail />
      </SidebarProvider>
    )
    expect(container.textContent).toContain("Toggle Sidebar")
    expect(
      container.querySelector('[data-sidebar="rail"]')?.getAttribute("aria-label")
    ).toBe("Toggle Sidebar")
  })

  it("takes trigger and rail labels from UiLabelsProvider", () => {
    const { container } = render(
      <UiLabelsProvider toggleSidebarLabel="تبديل الشريط الجانبي">
        <SidebarProvider>
          <SidebarTrigger />
          <SidebarRail />
        </SidebarProvider>
      </UiLabelsProvider>
    )
    expect(container.textContent).toContain("تبديل الشريط الجانبي")
    expect(
      container.querySelector('[data-sidebar="rail"]')?.getAttribute("aria-label")
    ).toBe("تبديل الشريط الجانبي")
  })
})
