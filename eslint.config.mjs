// Root flat config. Shared rules live in packages/lint-config.
import boundaries from "./packages/lint-config/index.mjs";
export default [
  { ignores: ["**/node_modules/**", "**/dist/**", "**/storybook-static/**", ".turbo/**"] },
  ...boundaries,
];
