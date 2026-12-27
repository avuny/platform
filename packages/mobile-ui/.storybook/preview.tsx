import type { Decorator, Preview } from "@storybook/react-vite"
import { localeDir, storybookGlobals } from "@avuny/ui-tokens"
import { useEffect } from "react"
import { View } from "react-native"
import { Uniwind } from "uniwind"
import { BoardLocaleContext, type BoardLocale } from "./locale"
import "./board.css"

// Dark/light and EN/AR are board globals from the shared
// @avuny/ui-tokens contract, mirroring the web-ui board: the
// decorator sets the Uniwind theme (the @variant light/dark values
// in board.css) plus lang/dir so RTL logical utilities and Arabic
// tracking rules apply exactly as in a host app. Every story
// renders in all four combinations. Web-rendered board only —
// no native claim (issue #65 native leg stays gated).
const withBoardGlobals: Decorator = (Story, context) => {
  const theme = context.globals.theme as "light" | "dark"
  const locale = context.globals.locale as BoardLocale
  useEffect(() => {
    Uniwind.setTheme(theme)
  }, [theme])
  return (
    <BoardLocaleContext.Provider value={locale}>
      <div lang={locale} dir={localeDir(locale)}>
        <View className="min-h-screen bg-background p-6">
          <Story />
        </View>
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
