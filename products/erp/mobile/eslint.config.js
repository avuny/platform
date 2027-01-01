// Host lint uses the root flat config so boundary and raw-value
// patterns in packages/lint-config match from the repo root, then
// spreads the host presets LAST, mirroring erp/web (gate F3,
// PR #179): apps for the composition root, features anchored at
// src/features so the generated client stays confined to *-api.ts
// in this host too. otherProducts keeps the root cross-product ban
// alive under the preset spread. The platformBan is the inverse of
// erp/web's: this is a native host, so web imports are banned in
// features.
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
      group: ["react-dom", "react-dom/*",
        "@avuny/web-ui", "@avuny/web-ui/*"],
      message: "erp/mobile is a native host: no web imports in features.",
    },
  }),
];
