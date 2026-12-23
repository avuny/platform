// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import LanguageSwitcher from "./language-switcher.js"
import { ModeToggle } from "./mode-toggle.js"

afterEach(cleanup)

describe("settings block copy (issue #65 cure train)", () => {
  it("ModeToggle renders host copy: EN values match the old hard-coded strings", () => {
    render(
      <ModeToggle
        theme="light"
        setTheme={vi.fn()}
        copy={{
          changeTheme: "Change theme",
          themes: { light: "Light", dark: "Dark", system: "System" },
        }}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "Change theme" }))
    expect(screen.getByRole("menuitem", { name: "Light" })).toBeTruthy()
    expect(screen.getByRole("menuitem", { name: "Dark" })).toBeTruthy()
    expect(screen.getByRole("menuitem", { name: "System" })).toBeTruthy()
  })

  it("ModeToggle renders Arabic host copy with no English defaults", () => {
    render(
      <ModeToggle
        theme="dark"
        setTheme={vi.fn()}
        copy={{
          changeTheme: "تغيير المظهر",
          themes: { light: "فاتح", dark: "داكن", system: "النظام" },
        }}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "تغيير المظهر" }))
    expect(screen.getByRole("menuitem", { name: "فاتح" })).toBeTruthy()
    expect(screen.getByRole("menuitem", { name: "داكن" })).toBeTruthy()
    expect(screen.getByRole("menuitem", { name: "النظام" })).toBeTruthy()
    expect(screen.queryByText("Change theme")).toBeNull()
  })

  it("LanguageSwitcher wires the required label prop to screen readers", () => {
    render(
      <LanguageSwitcher
        locale="ar"
        updateLocale={vi.fn()}
        label="تغيير اللغة"
      />
    )
    expect(screen.getByText("تغيير اللغة")).toBeTruthy()
  })
})
