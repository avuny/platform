#!/usr/bin/env node
// CI affected-resolution base (#84 CI cure). Thin shell over the
// tested rule in src/ci-affected.ts + adapter in
// src/ci-affected-cli.ts: reads CI_AFFECTED_* env and a
// changed-files list (argv[2], one path per line), prints
// shell-readable mode/base/filter/reason lines. The workflow
// line that consumes this is Khaled T3; until it lands, the
// interim rule stands (a merge-commit green is not evidence of
// a test run). Build first:
//   pnpm --filter @avuny/test-support build
import { readFileSync } from "node:fs"
import {
  formatCiAffectedResolution,
  parseCiAffectedEnv,
  resolveCiAffectedBase,
} from "../dist/index.js"

const filesText = process.argv[2] ? readFileSync(process.argv[2], "utf8") : ""
const input = parseCiAffectedEnv(process.env, filesText)
process.stdout.write(formatCiAffectedResolution(resolveCiAffectedBase(input)))
