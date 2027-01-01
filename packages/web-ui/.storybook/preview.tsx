import type { Decorator, Preview } from "@storybook/react-vite"
import { storybookGlobals } from "@avuny/ui-tokens"
import { BoardGlobals } from "./board-globals"
import type { BoardLocale } from "./locale"
import "./board.css"

// Dark/light and EN/AR are board globals from the shared
// @avuny/ui-tokens contract (issue #38 criterion 4; host landed with
// #35). They are applied at the document root, exactly as a host app
// does (books toggles .dark on document.documentElement): scoping
// .dark to a wrapper div let portal overlays (Dialog, Sheet,
// AlertDialog), which render into document.body, escape the dark
// tokens and show light surfaces in dark mode (issue #398). Every
// story renders in all four combinations.
const withBoardGlobals: Decorator = (Story, context) => {
  const theme = context.globals.theme as string
  const locale = context.globals.locale as BoardLocale
  return (
    <BoardGlobals dark={theme === "dark"} locale={locale}>
      <Story />
    </BoardGlobals>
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
