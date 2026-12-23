"use client"

import { MoonIcon, SunIcon } from "lucide-react"

import { Button } from "@avuny/web-ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@avuny/web-ui/components/dropdown-menu"

type Theme = "dark" | "light" | "system"

/** All user-visible copy, supplied by the host (no English defaults). */
export type ModeToggleCopy = {
  changeTheme: string
  themes: Record<Theme, string>
}

type Props = {
  theme: Theme
  setTheme: (theme: Theme) => void
  copy: ModeToggleCopy
}

export function ModeToggle({ theme, setTheme, copy }: Props) {
  const themeList: Theme[] = ["light", "dark", "system"]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="relative cursor-pointer"
            aria-label={copy.changeTheme}
          >
            <SunIcon className="h-[1.2rem] w-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
            <MoonIcon className="absolute h-[1.2rem] w-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
          </Button>
        }
      />

      <DropdownMenuContent align="end">
        {themeList.map((item) => (
          <DropdownMenuItem
            key={item}
            onClick={() => setTheme(item)}
            className={theme === item ? "bg-accent" : ""}
          >
            {copy.themes[item]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
