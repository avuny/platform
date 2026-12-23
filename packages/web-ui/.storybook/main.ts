import tailwindcss from "@tailwindcss/vite"
import type { StorybookConfig } from "@storybook/react-vite"

// Design board for @avuny/web-ui (issue #35). Stories live in
// src/stories; board.css is the board host global.css (books palette).
const config: StorybookConfig = {
  stories: ["../src/stories/**/*.stories.@(ts|tsx)"],
  framework: { name: "@storybook/react-vite", options: {} },
  viteFinal: async (vite) => {
    vite.plugins = [...(vite.plugins ?? []), tailwindcss()]
    vite.resolve = {
      ...vite.resolve,
      alias: [
        ...(Array.isArray(vite.resolve?.alias) ? vite.resolve.alias : []),
        {
          find: /^@avuny\/web-ui\/(.*)$/,
          replacement: new URL("../src/$1", import.meta.url).pathname,
        },
      ],
    }
    return vite
  },
}

export default config
