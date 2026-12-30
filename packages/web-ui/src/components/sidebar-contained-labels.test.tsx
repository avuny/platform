// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { Sidebar, SidebarProvider, SidebarRail, SidebarTrigger } from "./sidebar.js"
import { UiLabelsProvider } from "@avuny/web-ui/providers/ui-labels-provider"

let mobileViewport = false

beforeAll(() => {
  // jsdom has no matchMedia, which the sidebar provider reads.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: mobileViewport,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
})

afterEach(() => {
  cleanup()
  mobileViewport = false
  window.innerWidth = 1024
})

/**
 * #371 (split from PR #362): a host layout may dock the desktop sidebar
 * inside the SidebarProvider wrapper (`contained`) so the panel cannot
 * cover host chrome above the provider, and the sidebar's accessible
 * names follow the app-provided UiLabels. The wrapper establishes the
 * positioning context itself, and sidebar labels have no English
 * fallback: the provider type requires all three together.
 */
describe("sidebar contained mode and labels (#371)", () => {
  it("docks the desktop panel in-flow when contained", () => {
    const { container } = render(
      <UiLabelsProvider closeLabel="إغلاق" sidebarTitle="الشريط الجانبي" sidebarDescription="يعرض الشريط الجانبي للجوال." toggleSidebarLabel="تبديل الشريط الجانبي">
      <SidebarProvider>
        <Sidebar contained>
          <div>nav</div>
        </Sidebar>
      </SidebarProvider>
      </UiLabelsProvider>
    )
    const wrapper = container.querySelector('[data-slot="sidebar-wrapper"]')
    // The wrapper is the containing block: without `relative` the
    // absolute panel would anchor to a distant ancestor.
    expect(wrapper?.className).toContain("relative")
    const panel = container.querySelector('[data-slot="sidebar-container"]')
    expect(panel?.className).toContain("absolute")
    expect(panel?.className).toContain("h-full")
    expect(panel?.className).not.toContain("fixed")
    expect(panel?.className).not.toContain("h-svh")
  })

  it("keeps the viewport-fixed panel by default", () => {
    const { container } = render(
      <UiLabelsProvider closeLabel="إغلاق" sidebarTitle="الشريط الجانبي" sidebarDescription="يعرض الشريط الجانبي للجوال." toggleSidebarLabel="تبديل الشريط الجانبي">
      <SidebarProvider>
        <Sidebar>
          <div>nav</div>
        </Sidebar>
      </SidebarProvider>
      </UiLabelsProvider>
    )
    const panel = container.querySelector('[data-slot="sidebar-container"]')
    expect(panel?.className).toContain("fixed")
    expect(panel?.className).toContain("h-svh")
    expect(panel?.className).not.toContain("absolute")
  })

  it("names the trigger and rail from UiLabels when provided", () => {
    render(
      <UiLabelsProvider closeLabel="إغلاق" sidebarTitle="الشريط الجانبي" sidebarDescription="يعرض الشريط الجانبي للجوال." toggleSidebarLabel="تبديل الشريط الجانبي">
        <SidebarProvider>
          <SidebarTrigger />
          <SidebarRail />
        </SidebarProvider>
      </UiLabelsProvider>
    )
    expect(
      screen.getAllByRole("button", { name: "تبديل الشريط الجانبي" })
    ).toHaveLength(2)
    expect(screen.queryByRole("button", { name: "Toggle Sidebar" })).toBeNull()
  })

  it("throws without sidebar labels instead of empty/English names (#387)", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    try {
      // No provider at all.
      expect(() =>
        render(
          <SidebarProvider>
            <SidebarTrigger />
          </SidebarProvider>
        )
      ).toThrow(/UiLabelsProvider is required/)
      cleanup()
      // Dialog-only provider (closeLabel only) does not satisfy a sidebar.
      expect(() =>
        render(
          <UiLabelsProvider closeLabel="إغلاق">
            <SidebarProvider>
              <SidebarTrigger />
            </SidebarProvider>
          </UiLabelsProvider>
        )
      ).toThrow(/Sidebar labels are required.*toggleSidebarLabel/)
      expect(
        screen.queryByRole("button", { name: "Toggle Sidebar" })
      ).toBeNull()
    } finally {
      consoleError.mockRestore()
    }
  })

  it("hides the collapsed contained panel outside the host, rail stays visible", () => {
    const { container } = render(
      <div style={{ marginLeft: 200 }}>
        <UiLabelsProvider closeLabel="إغلاق" sidebarTitle="الشريط الجانبي" sidebarDescription="يعرض الشريط الجانبي للجوال." toggleSidebarLabel="تبديل الشريط الجانبي">
          <SidebarProvider defaultOpen={false}>
            <Sidebar contained>
              <SidebarRail />
            </Sidebar>
          </SidebarProvider>
        </UiLabelsProvider>
      </div>
    )
    const panel = container.querySelector('[data-slot="sidebar-container"]')
    // Offcanvas + contained: invisible, so no part shows in an offset
    // host with visible overflow; the rail opts back into visible.
    expect(panel?.className).toContain(
      "group-data-[collapsible=offcanvas]:invisible"
    )
    const rail = container.querySelector('[data-slot="sidebar-rail"]')
    // Exact class token: a substring check would also pass for
    // "invisible" (gate 8217596935 finding 2).
    expect(rail?.classList.contains("visible")).toBe(true)
    expect(rail?.classList.contains("invisible")).toBe(false)
    expect(
      screen.getByRole("button", { name: "تبديل الشريط الجانبي" })
    ).toBeTruthy()
  })

  it("names the mobile Sheet dialog from UiLabels when opened", () => {
    mobileViewport = true
    window.innerWidth = 375
    render(
      <UiLabelsProvider closeLabel="إغلاق" sidebarTitle="الشريط الجانبي" sidebarDescription="يعرض الشريط الجانبي للجوال." toggleSidebarLabel="تبديل الشريط الجانبي">
        <SidebarProvider>
          <Sidebar>
            <div>nav</div>
          </Sidebar>
          <SidebarTrigger />
        </SidebarProvider>
      </UiLabelsProvider>
    )
    fireEvent.click(
      screen.getByRole("button", { name: "تبديل الشريط الجانبي" })
    )
    const dialog = screen.getByRole("dialog", { name: "الشريط الجانبي" })
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy()
    expect(screen.getByText("يعرض الشريط الجانبي للجوال.")).toBeTruthy()
  })

  it("throws for the mobile Sheet without sidebar labels (#387)", () => {
    mobileViewport = true
    window.innerWidth = 375
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    try {
      expect(() =>
        render(
          <UiLabelsProvider closeLabel="إغلاق">
            <SidebarProvider>
              <Sidebar>
                <div>nav</div>
              </Sidebar>
              <SidebarTrigger />
            </SidebarProvider>
          </UiLabelsProvider>
        )
      ).toThrow(/Sidebar labels are required/)
      expect(screen.queryByRole("dialog", { name: "Sidebar" })).toBeNull()
      expect(screen.queryByText("Displays the mobile sidebar.")).toBeNull()
    } finally {
      consoleError.mockRestore()
    }
  })
})
