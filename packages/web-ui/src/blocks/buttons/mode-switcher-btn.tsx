"use client"

import {
  ModeToggle,
  type ModeToggleCopy,
} from "@avuny/web-ui/blocks/settings/mode-toggle"
import { useTheme } from "@avuny/web-ui/providers/theme-provider"

export default function ModeSwitcherBtn({ copy }: { copy: ModeToggleCopy }) {
  const { theme, setTheme } = useTheme()

  return <ModeToggle theme={theme} setTheme={setTheme} copy={copy} />
}
