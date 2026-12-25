// Host lint: root flat config first (boundary/raw-value patterns
// match from the repo root), then the `apps` boundary preset LAST
// (issue #36, preset from #66): flat config replaces a rule's
// options per file group, so the preset's final entry per group
// carries all its restrictions — primitives banned, blocks legal,
// semantic role tokens + logical RTL utilities only, error from
// zero. Probe: packages/lint-config/boundaries.test.mjs.
import rootConfig from "../../../eslint.config.mjs";
import { apps } from "../../../packages/lint-config/boundaries.mjs";

export default [...rootConfig, ...apps];
