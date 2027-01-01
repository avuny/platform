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
// Root state from before the first mounted board, restored when the
// last board unmounts so a dark/ar story cannot leak html.dark,
// lang="ar" or dir="rtl" into whatever renders next in the preview
// document. Ref-counted: unmounting one of several mounted boards
// must not clobber the root the others still own.
let mountedBoards = 0
let rootBeforeBoards: { dark: boolean; lang: string; dir: string } | null =
  null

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
    if (mountedBoards === 0) {
      rootBeforeBoards = {
        dark: document.documentElement.classList.contains("dark"),
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
      }
    }
    mountedBoards += 1
    return () => {
      mountedBoards -= 1
      if (mountedBoards === 0 && rootBeforeBoards) {
        document.documentElement.classList.toggle(
          "dark",
          rootBeforeBoards.dark,
        )
        document.documentElement.lang = rootBeforeBoards.lang
        document.documentElement.dir = rootBeforeBoards.dir
        rootBeforeBoards = null
      }
    }
  }, [])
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
