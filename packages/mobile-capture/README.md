# @avuny/mobile-capture

The native capture harness: an Android emulator job, a screenshot driver
and an artifact layout that any mobile app in this repository can point
at itself.

It exists because "we cannot capture native screens without a device" was
false, and because the knowledge that makes it work (KVM on the hosted
runner, the emulator launch that actually boots, the artifact layout a
reviewer can read) should be written down once instead of re-derived per
app.

## What the harness owns, and what the app supplies

The harness owns the emulator, the run, and the artifact layout:

- `scripts/run-capture.sh` — boots the emulator, installs the APK, drives
  every cell, collects logs, writes the index.
- `src/config.ts` — the config contract, validated before anything
  expensive runs. A capture set that silently drops Arabic or dark fails
  the config, not the review.
- `src/flows.ts` — the flow contract. Each cell names the strings its flow
  must assert on the device; `verify-flows` runs before the build, so a
  cell whose flow never asserts its locale or scheme fails there instead
  of producing a screenshot the index would mislabel.
- `src/artifacts.ts` — one directory per cell plus `index.md` naming every
  image with its locale, scheme and flow. Diagnostics live in a sibling
  `diagnostics/<cell>/` (`ui.xml`, `screen.png`, Maestro's debug output) and
  are never counted as captures: a cell with no real screenshot fails the
  index even when a diagnostic image exists.
- `.github/workflows/mobile-capture.yml` — the reusable workflow
  (`workflow_call`) with the runner, JDK, Maestro, artifact upload.

The app supplies only:

1. **A capture config** (`capture.config.json`) naming its app dir, package
   id, APK path, build/prebuild commands, optional gradle task and seed,
   and its cells.
2. **One Maestro flow per cell** that reaches that cell's state, asserts
   the strings the cell declares in `expect`, and calls `takeScreenshot`.
   A journey whose later steps depend on state produced mid-flow (a
   one-time code, a seeded id) may split a cell into `phases`: flows run
   in order against the same installed app, and a phase may name a host
   `hook` command run before it. The hook's `KEY=value` stdout lines are
   passed to that phase's flow as Maestro env and are never echoed to
   the job log (they may carry a secret); a failing hook fails the cell.
   Hook stderr is the diagnostic channel and must be secret-free: the
   runner surfaces its last line as a check annotation on failure.
   Hook env may not set `CELL_*` keys (the runner owns those labels),
   repeat a key, or carry an empty value. The first phase's flow must
   be the cell's `flow`, and the first phase may not name a hook.
3. **Fixtures and a seed**, if reaching a cell needs data or a session.

Nothing in the generic half names an app. If a file here mentions one app,
that is the bug.

## Adopting it in a second mobile app

The whole reusability claim, as a checklist:

- [ ] Add `capture.config.json` beside the app's `package.json` with
      `app`, `appDir`, `packageName`, `apkPath`, `build`, `prebuild`, and
      `gradleTask` if the app's release task is not `assembleRelease`.
- [ ] Add one flow per cell under `e2e-capture/`, named in the config, each
      asserting the strings its cell declares in `expect` **above** its
      `takeScreenshot` step. Cells must cover `en`/`ar` x `light`/`dark` -
      the config rejects anything less.
- [ ] Keep each capture flow self-contained: `verify-flows` rejects
      `runFlow` (inline the steps instead), and rejects `optional` or
      `when` on an `assertVisible`, because Maestro lets both continue after
      a failed assertion, which would leave the index claiming a state the
      run never proved. Factoring shared steps out is fine for other test
      flows, not for capture flows.
- [ ] Do not put an assertion inside `repeat` or `while`. The checker does
      not look inside those blocks: the assertion would sit above the
      screenshot, look unconditional, and may never run. This is a known
      gap in `verify-flows`, named here rather than papered over.
- [ ] Do not change the asserted state between the assertion and the
      `takeScreenshot`. Ordering is checked; "nothing happened in between"
      is not, and a tap that flips the theme after the assertion would
      still produce a screenshot the cell's label does not describe.
- [ ] Make every cell reachable on the shipped head without seeded state,
      or add a `seed` command that creates what the cells need.
- [ ] Add `android.package` to the app's `app.json` so prebuild has a
      stable application id.
- [ ] Add a caller workflow next to `erp-mobile-capture.yml`:
      `uses: ./.github/workflows/mobile-capture.yml` with `config:` pointing
      at that app's `capture.config.json`.
- [ ] Name the new caller in the pull-request `paths:` filter, **and
      include `packages/mobile-capture/**` plus
      `.github/workflows/mobile-capture.yml` and the caller itself**, so a
      harness change re-runs that app's captures. Omitting those is the
      trap: the app would never capture again after the harness moved.

That is the whole adoption: one config, one flow per cell, one caller
workflow. No edits inside this package.

## Running it locally

```bash
pnpm --filter @avuny/mobile-capture build
CAPTURE_CONFIG=<path to that app's capture.config.json> \
  bash packages/mobile-capture/scripts/run-capture.sh
```

The config path is the app's own, for example the one this repository
already has beside its first caller. The script takes it from
`CAPTURE_CONFIG` and derives everything else from the config, which is why
nothing here needs editing for a second app.

Requires an Android SDK, an accelerated emulator (`/dev/kvm`), Java 17 and
Maestro on `PATH`. The run leaves `capture-artifacts/` with the index, the
screenshots, `emulator.log`, `logcat.txt` and `device.txt`.

## What a green run does and does not prove

Proves: the app builds, installs and renders the captured cells on an
Android emulator, at the head named in `device.txt`, with the images in
the artifact.

Does not prove: iOS (no macOS job exists here — see below), real-device
behaviour, push notifications, camera/biometrics, store builds, or that a
reviewer looked at the images. The review rule stands: link the artifact,
name the images inspected.

## Limits, named rather than smoothed over

- **Android only.** The workflow runs `ubuntu-latest`. iOS would need a
  `macos-latest` job with Xcode; nothing in this repository has one, and
  this package does not pretend otherwise.
- **Maestro.** The driver is Maestro, approved for capture and
  related validation (not as the exclusive testing framework for all
  mobile behaviour) by the owner as `khni` on #420, comment
  8253385924 (https://github.com/avuny/platform/issues/420#issuecomment-8253385924), recorded `accepted` in
  `docs/decisions/D-0017-maestro-mobile-capture.md`, which supersedes
  decision 4's Maestro rejection for that scope only.
- **Home.** The package sits at root `packages/` with one caller
  (the ERP workflow), short of the promotion rule in
  `.agents/rules/30-boundaries.md`. The root-level home was authorised
  by the same owner ruling as a shared infrastructure component, not a
  place for arbitrary application-specific logic; the promotion rule
  remains the standard for other packages.
- **No store credentials, no device.** The emulator path needs neither.
  TestFlight/Play uploads and real-device runs are a different job.
- **The Android build is the app's.** The harness runs `gradleTask` in
  `appDir/android` and installs the APK at `apkPath`; it does not fix an
  app whose dependencies do not resolve or whose release task differs.
- **What the KVM gate proves.** That `/dev/kvm` exists and the runner user
  can use it. Acceleration is proved separately by `emulator
  -accel-check`, which runs before the AVD is created.
