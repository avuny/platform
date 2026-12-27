import tailwindcss from "@tailwindcss/vite"
import type { StorybookConfig } from "@storybook/react-vite"
import { uniwind } from "uniwind/vite"
import { transformWithEsbuild } from "vite"

// Design board for @avuny/mobile-ui (issue #65 slice, coordinator
// delta 197), mirroring packages/web-ui/.storybook/main.ts: stories
// live in src/stories; board.css is the board host global.css
// (books mobile shape, platform board palette). The uniwind Vite
// plugin aliases react-native to react-native-web for this
// web-rendered board only — no native claim; native captures stay
// gated on PR #179 + the Khaled EAS/device route.
const config: StorybookConfig = {
  stories: ["../src/stories/**/*.stories.@(ts|tsx)"],
  framework: { name: "@storybook/react-vite", options: {} },
  viteFinal: async (vite) => {
    // react-native-web / reanimated read the Metro __DEV__ global.
    vite.define = { ...vite.define, __DEV__: "false" }
    vite.plugins = [
      ...(vite.plugins ?? []),
      uniwind({ cssEntryFile: ".storybook/board.css" }),
      {
        // @rn-primitives/* ships JSX inside dist/*.mjs (Metro
        // transpiles it in a native host); Rollup cannot parse it,
        // so transform those files as JSX for this board only.
        name: "rn-primitives-jsx",
        enforce: "pre" as const,
        async transform(code: string, id: string) {
          if (!id.includes("@rn-primitives")) return null
          return transformWithEsbuild(code, id, {
            loader: "jsx",
            jsx: "automatic",
            format: "esm",
          })
        },
      },
      tailwindcss(),
    ]
    vite.resolve = {
      ...vite.resolve,
      // Prefer .web.* variants (react-native-svg ships
      // ReactNativeSVG.web.ts / elements.web.ts) over the fabric
      // native entries Rollup cannot bundle for the web board.
      extensions: [
        ".web.tsx",
        ".web.ts",
        ".web.jsx",
        // .web.mjs before .web.js: @rn-primitives ships both, and
        // its CJS .web.js twin calls require() in the browser
        // ("require is not defined" at render); reanimated ships
        // only .web.js, so it still resolves below.
        ".web.mjs",
        ".web.js",
        ...(vite.resolve?.extensions ?? [
          ".mjs",
          ".js",
          ".mts",
          ".ts",
          ".jsx",
          ".tsx",
          ".json",
        ]),
      ],
      alias: [
        ...(Array.isArray(vite.resolve?.alias) ? vite.resolve.alias : []),
        { find: /^react-native$/, replacement: "react-native-web" },
        {
          // Board-host shim: screens' fabric entry pulls Flow-typed
          // react-native internals Rollup cannot parse; on web the
          // primitives render React.Fragment instead (see shim).
          find: /^react-native-screens$/,
          replacement: new URL("./shims/react-native-screens.tsx", import.meta.url)
            .pathname,
        },
        {
          // Source entry so .web.* resolution applies; the package
          // main (lib/module) hard-imports fabric native components.
          find: /^react-native-svg$/,
          replacement: "react-native-svg/src/index.ts",
        },
        {
          find: /^@avuny\/mobile-ui\/(.*)$/,
          replacement: new URL("../src/$1", import.meta.url).pathname,
        },
      ],
    }
    return vite
  },
}

export default config
