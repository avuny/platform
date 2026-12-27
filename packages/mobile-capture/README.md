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
- `src/artifacts.ts` — one directory per cell plus `index.md` naming every
  image with its locale, scheme and flow.
- `.github/workflows/mobile-capture.yml` — the reusable workflow
  (`workflow_call`) with the runner, JDK, Maestro, artifact upload.

The app supplies only:

1. **A capture config** (`capture.config.json`) naming its app dir, package
   id, APK path, build/prebuild commands, optional seed, and its cells.
2. **One Maestro flow per cell** that reaches that cell's state and calls
   `takeScreenshot`.
3. **Fixtures and a seed**, if reaching a cell needs data or a session.

Nothing in the generic half names an app. If a file here mentions one app,
that is the bug.

## Adopting it in a second mobile app

The whole reusability claim, as a checklist:

- [ ] Add `capture.config.json` beside the app's `package.json` with
      `app`, `appDir`, `packageName`, `apkPath`, `build`, `prebuild`.
- [ ] Add one flow per cell under `e2e-capture/`, named in the config, each
      ending in `takeScreenshot`. Cells must cover `en`/`ar` × `light`/`dark`
      — the config rejects anything less.
- [ ] Make every cell reachable on the shipped head without seeded state,
      or add a `seed` command that creates what the cells need.
- [ ] Add `android.package` to the app's `app.json` so prebuild has a
      stable application id.
- [ ] Add a caller workflow next to `erp-mobile-capture.yml`:
      `uses: ./.github/workflows/mobile-capture.yml` with `config:` pointing
      at that app's `capture.config.json`.
- [ ] Name the new caller in the pull-request `paths:` filter so the job
      runs on that app's changes.

That is the whole adoption: one config, one flow per cell, one caller
workflow. No edits inside this package.

## Running it locally

```bash
pnpm --filter @avuny/mobile-capture build
CAPTURE_CONFIG=products/<product>/mobile/capture.config.json \
  bash packages/mobile-capture/scripts/run-capture.sh
```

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
- **Maestro.** The driver is Maestro because that is what the source
  harness used. `packages/test-support/README.md` records Maestro as
  rejected under decision 4 — that conflict is real and is called out in
  the pull request that added this package; it needs a ruling, not a quiet
  substitution.
- **No store credentials, no device.** The emulator path needs neither.
  TestFlight/Play uploads and real-device runs are a different job.
