// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { Sidebar, SidebarProvider, SidebarRail, SidebarTrigger } from "./sidebar.js"
import { UiLabelsProvider } from "@avuny/web-ui/providers/ui-labels-provider"

beforeAll(() => {
  // jsdom has no matchMedia, which the sidebar provider reads.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
})

afterEach(cleanup)

/**
 * #371 (split from PR #362): a host layout may dock the desktop sidebar
 * inside its own positioned ancestor (`contained`) so the panel cannot
 * cover host chrome above the layout, and the sidebar's accessible
 * names follow the app-provided UiLabels instead of hardcoded English.
 * Both are opt-in: defaults keep the previous rendering.
 */
describe("sidebar contained mode and labels (#371)", () => {
  it("docks the desktop panel in-flow when contained", () => {
    const { container } = render(
      <SidebarProvider>
        <Sidebar contained>
          <div>nav</div>
        </Sidebar>
      </SidebarProvider>
    )
    const panel = container.querySelector('[data-slot="sidebar-container"]')
    expect(panel?.className).toContain("absolute")
    expect(panel?.className).toContain("h-full")
    expect(panel?.className).not.toContain("fixed")
    expect(panel?.className).not.toContain("h-svh")
  })

  it("keeps the viewport-fixed panel by default", () => {
    const { container } = render(
      <SidebarProvider>
        <Sidebar>
          <div>nav</div>
        </Sidebar>
      </SidebarProvider>
    )
    const panel = container.querySelector('[data-slot="sidebar-container"]')
    expect(panel?.className).toContain("fixed")
    expect(panel?.className).toContain("h-svh")
    expect(panel?.className).not.toContain("absolute")
  })

  it("names the trigger and rail from UiLabels when provided", () => {
    render(
      <UiLabelsProvider toggleSidebarLabel="تبديل الشريط الجانبي">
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

  it("keeps the English toggle name without a provider", () => {
    render(
      <SidebarProvider>
        <SidebarTrigger />
      </SidebarProvider>
    )
    expect(screen.getByRole("button", { name: "Toggle Sidebar" })).toBeTruthy()
  })
})
