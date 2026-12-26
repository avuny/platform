// Package lint uses the root flat config so boundary and raw-value
// patterns in packages/lint-config match from the repo root, then
// spreads the host presets LAST (issue #164): apps for the
// composition root, features anchored at src/features where the
// in-host feature modules live. otherProducts keeps the root
// cross-product ban alive under the preset spread.
import rootConfig from "../../../eslint.config.mjs";
import { appsFor, featuresFor } from "../../../packages/lint-config/boundaries.mjs";

export default [
  ...rootConfig,
  ...appsFor({ otherProducts: ["workout"] }),
  ...featuresFor({
    prefix: "src/features",
    otherProducts: ["workout"],
    headless: false,
    platformBan: {
      group: ["react-native", "react-native-*", "expo", "expo-*",
        "@avuny/mobile-ui", "@avuny/mobile-ui/*"],
      message: "erp/web is a web host: no native imports in features.",
    },
  }),
];
