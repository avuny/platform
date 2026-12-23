import type { Decorator, Preview } from "@storybook/react-vite"
import { localeDir, storybookGlobals } from "@avuny/ui-tokens"
import { BoardLocaleContext, type BoardLocale } from "./locale"
import "./board.css"

// Dark/light and EN/AR are board globals from the shared
// @avuny/ui-tokens contract (issue #38 criterion 4; host landed with
// #35): the decorator sets the .dark class the theme.css custom
// variant keys on, plus lang/dir so RTL logical utilities and Arabic
// tracking rules apply exactly as in a host app. Every story renders
// in all four combinations.
const withBoardGlobals: Decorator = (Story, context) => {
  const theme = context.globals.theme as string
  const locale = context.globals.locale as BoardLocale
  const dark = theme === "dark"
  return (
    <BoardLocaleContext.Provider value={locale}>
      <div
        className={dark ? "dark" : undefined}
        lang={locale}
        dir={localeDir(locale)}
      >
        <div className="min-h-screen bg-background p-6 font-sans text-foreground">
          <Story />
        </div>
      </div>
    </BoardLocaleContext.Provider>
  )
}

const preview: Preview = {
  decorators: [withBoardGlobals],
  globalTypes: {
    theme: {
      description: storybookGlobals.theme.name,
      defaultValue: storybookGlobals.theme.defaultValue,
      toolbar: {
        title: storybookGlobals.theme.name,
        icon: storybookGlobals.theme.toolbar.icon,
        items: storybookGlobals.theme.toolbar.items.map((item) => ({
          value: item.value,
          title: item.title,
        })),
        dynamicTitle: storybookGlobals.theme.toolbar.dynamicTitle,
      },
    },
    locale: {
      description: storybookGlobals.locale.name,
      defaultValue: storybookGlobals.locale.defaultValue,
      toolbar: {
        title: storybookGlobals.locale.name,
        icon: storybookGlobals.locale.toolbar.icon,
        items: storybookGlobals.locale.toolbar.items.map((item) => ({
          value: item.value,
          title: item.title,
        })),
        dynamicTitle: storybookGlobals.locale.toolbar.dynamicTitle,
      },
    },
  },
  parameters: { layout: "fullscreen" },
}

export default preview
