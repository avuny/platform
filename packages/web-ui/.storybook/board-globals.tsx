import { useLayoutEffect, type ReactNode } from "react"
import { localeDir } from "@avuny/ui-tokens"
import { BoardLocaleContext, type BoardLocale } from "./locale"

/**
 * Apply board theme/locale at the document root, the host way.
 *
 * Books hosts toggle `dark` on `document.documentElement`
 * (apps/landing ThemeProvider) and set lang/dir on the root element
 * (apps/web language provider). Scoping `.dark` to a decorator
 * wrapper instead lets portal overlays (Dialog, Sheet, AlertDialog),
 * which render into `document.body`, escape the dark tokens and
 * resolve the light `:root` values in dark mode (issue #398).
 */
export function applyBoardGlobals(
  doc: Document,
  { dark, locale }: { dark: boolean; locale: BoardLocale },
): void {
  doc.documentElement.classList.toggle("dark", dark)
  doc.documentElement.lang = locale
  doc.documentElement.dir = localeDir(locale)
}

/**
 * Board wrapper the Storybook decorator renders around every story.
 * Lives beside `applyBoardGlobals` (not inline in preview.tsx) so the
 * wiring itself — effect applied on mount and on theme/locale change
 * — is pinned by board-globals.test.tsx, not only the helper.
 */
export function BoardGlobals({
  dark,
  locale,
  children,
}: {
  dark: boolean
  locale: BoardLocale
  children: ReactNode
}) {
  useLayoutEffect(() => {
    applyBoardGlobals(document, { dark, locale })
  }, [dark, locale])
  return (
    <BoardLocaleContext.Provider value={locale}>
      <div className="min-h-screen bg-background p-6 font-sans text-foreground">
        {children}
      </div>
    </BoardLocaleContext.Provider>
  )
}
