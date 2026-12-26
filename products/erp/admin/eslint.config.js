// Placeholder host, config-only wiring (issue #164): root config
// plus the apps preset, so the boundary bans are already in force
// when the first src/ file lands. Lint script stays placeholder
// until then.
import rootConfig from "../../../eslint.config.mjs";
import { appsFor } from "../../../packages/lint-config/boundaries.mjs";

export default [...rootConfig, ...appsFor({ otherProducts: ["workout"] })];
