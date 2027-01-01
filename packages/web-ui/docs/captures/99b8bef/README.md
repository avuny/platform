# Portal-overlay dark captures — 99b8bef

Captured by avuny-agent-030 from the Storybook board build at code
head `99b8bef3a465a92890a509779e58f18044f62171` (dev `ec752351`),
served locally and photographed with headless Chromium (Playwright)
via board globals `theme`/`locale`, opening the overlay before each
shot (issue #398). This commit adds only these captures and this
note; no code changes, so the board photographed is the board at
that head.

Files: opened Dialog EN/AR x dark/light (4) plus opened Sheet
EN/AR dark (2). Human-inspected: dark Dialog cells show a dark
surface with readable text and footer Save/Close (حفظ/إغلاق), RTL in
Arabic; light cells unchanged (white surface). Sheet dark cells
show a dark surface in both locales. Named observation, not fixed
here: in the Arabic Sheet capture the close glyph overlaps the
title's first letters — pre-existing sheet header layout, out of
#398 scope; tracked as issue #419.

Computed-style probe at capture time: dark Dialog/Sheet background
`oklch(0.225 0.019 276)`, text `oklch(0.968 0.006 276)`, root
element carries class `dark` with matching lang/dir; light Dialog
background `oklch(1 0 0)`, no `dark` class.
