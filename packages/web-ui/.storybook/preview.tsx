import type { Decorator, Preview } from "@storybook/react-vite"
import { BoardLocaleContext, type BoardLocale } from "./locale"
import "./board.css"

// Dark/light and EN/AR are board globals (issue #35): the decorator sets
// the .dark class the theme.css custom variant keys on, plus lang/dir so
// RTL logical utilities and Arabic tracking rules apply exactly as in a
// host app. Every story renders in all four combinations.
const withBoardGlobals: Decorator = (Story, context) => {
  const theme = context.globals.theme as string
  const locale = context.globals.locale as BoardLocale
  const dark = theme === "dark"
  return (
    <BoardLocaleContext.Provider value={locale}>
      <div
        className={dark ? "dark" : undefined}
        lang={locale}
        dir={locale === "ar" ? "rtl" : "ltr"}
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
      description: "Colour scheme",
      defaultValue: "light",
      toolbar: {
        title: "Theme",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
    locale: {
      description: "Locale / direction",
      defaultValue: "en",
      toolbar: {
        title: "Locale",
        items: [
          { value: "en", title: "English (LTR)" },
          { value: "ar", title: "العربية (RTL)" },
        ],
        dynamicTitle: true,
      },
    },
  },
  parameters: { layout: "fullscreen" },
}

export default preview
