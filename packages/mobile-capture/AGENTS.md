# packages/mobile-capture

The native capture harness. Read `README.md` first; it carries the
adoption checklist that is the whole reusability claim.

Rules for this package:

- The generic half may not name an app, a package id, a screen or a flow.
  App specifics live in that app's `capture.config.json` and its
  `e2e-capture/` flows.
- A config that cannot reach `en`/`ar` x `light`/`dark` is invalid, not
  "partially captured". `src/config.ts` enforces it; do not relax it to
  make a run green.
- A run whose cell produced no screenshot fails the index step. Evidence
  is the image, not the green job.
- Emulator knowledge (KVM, boot, launch flags) belongs in
  `scripts/run-capture.sh` with the reason beside it. It was expensive to
  learn once; do not move it into a workflow step where it will be lost.
