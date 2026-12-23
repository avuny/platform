// Package lint uses the root flat config so boundary patterns in
// packages/lint-config match from the repo root, then spreads the
// mobileUi boundary preset LAST (issue #66): flat config replaces
// a rule's options per file group, so the preset's final entry per
// group carries all its restrictions (probe: boundaries.test.mjs).
import rootConfig from "../../eslint.config.mjs";
import { mobileUi } from "../lint-config/boundaries.mjs";

export default [...rootConfig, ...mobileUi];
