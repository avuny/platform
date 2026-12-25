#!/usr/bin/env node
// Advisory CI-tier reporter (#84 S2a). Thin shell over the tested
// rule in src/ci-tier.ts + adapter in src/ci-tier-cli.ts: reads
// CI_TIER_* env and a changed-files list (argv[2], one path per
// line), prints the job-summary markdown, exits 0. It gates
// nothing — verify runs in every tier; gating the expensive
// integration/e2e jobs is #84 slice 4. Build first:
//   pnpm --filter @avuny/test-support build
import { readFileSync } from "node:fs"
import {
  decideCiTier,
  formatCiTierSummary,
  parseCiTierEnv,
} from "../dist/index.js"

const filesText = process.argv[2] ? readFileSync(process.argv[2], "utf8") : ""
const input = parseCiTierEnv(process.env, filesText)
process.stdout.write(formatCiTierSummary(input, decideCiTier(input)))
