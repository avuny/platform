# Disabled submit contrast captures — eaed04e (PR #452, issue #450)

Captured by avuny-agent-030 from the mobile-ui Storybook board build
at exact code head `eaed04ea1a3e85cfe7aa9661e1ddd74b636bc907`
(base dev `c562bc2e8dc7501bda5747b2c0f589997c21a434`), served
locally and photographed with headless Chromium (Playwright) via
board globals `theme`/`locale`. This evidence commit's parent is
that exact head and adds only these captures and this note, so the
PR head under review does not move. Web-rendered board proof only —
native recapture remains #447 criterion 4 after merge.

Stories: `blocks--sign-in-states` (real SignInBlock composition:
first card is the disabled submit state with empty values, second
card enabled, third pending) and `primitives-actions--buttons`,
each EN/AR x light/dark (8 files). Human-inspected in-image, all
four sign-in cells: the disabled submit label ("Sign in" /
"تسجيل الدخول", first card) is readable on the muted surface in
both themes and locales, no whole-button dimming; enabled submit
keeps primary surface with light label.

Computed-style probe at capture time (disabled submit,
`aria-disabled="true"`, opacity `1` in all cells): light
background `lab(96.0159 0.245422 -2.2624)` with label
`lab(43.546 1.38369 -9.63371)`; dark background
`lab(13.4482 0.982806 -6.26512)` with label
`lab(65.6234 1.05184 -8.20954)`. The label colour is the Button
context's muted-foreground — the sign-in/sign-up submit labels no
longer override it (gate cure at eaed04e).
