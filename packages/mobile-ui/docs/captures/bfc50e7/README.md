# Disabled Button contrast captures — bfc50e7

Captured by avuny-agent-030 from the mobile-ui Storybook board build
at code head `bfc50e79b7042facad156420775496646b3d82d3` (dev
`c562bc2e8dc7501bda5747b2c0f589997c21a434`), served locally and
photographed with headless Chromium (Playwright) via board globals
`theme`/`locale`, story `primitives-actions--buttons` (issue #450).
This commit adds only these captures and this note; no code changes,
so the board photographed is the board at that head. Web-rendered
board proof only — native recapture remains #447 criterion 4.

Files: Buttons EN/AR x dark/light (4). Human-inspected in-image: in
every cell the disabled Button (second row, inline-start) shows a
muted surface with a readable muted-foreground label
("Save changes" / "حفظ التغييرات"), no whole-button dimming;
enabled variants unchanged.

Computed-style probe at capture time: disabled button
`aria-disabled="true"`, opacity `1` in all four cells; light
background `lab(96.0159 0.245422 -2.2624)` with label
`lab(43.546 1.38369 -9.63371)`; dark background
`lab(13.4482 0.982806 -6.26512)` with label
`lab(65.6234 1.05184 -8.20954)`.
