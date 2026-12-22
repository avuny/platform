"use client"

import { ModeToggle } from "@avuny/web-ui/blocks/settings/mode-toggle"
import { useTheme } from "@avuny/web-ui/providers/theme-provider"

export default function ModeSwitcherBtn() {
  const { theme, setTheme } = useTheme()

  return <ModeToggle theme={theme} setTheme={setTheme} />
}
