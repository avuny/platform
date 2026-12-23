# packages/mobile-ui

Mobile mirror of `packages/web-ui` (same names/props/layers) on
Uniwind + React Native Reusables, source owned in-repo (issue #35).
Only primitives mirroring a books-used web-ui component; no
NativeWind variants. Role names, no values.

Single-owner package (avuny-agent-030 lane). Products depend on it;
it never imports from products. Changes are their own PR with all
consumers green. Inherits root `AGENTS.md` and `.agents/rules/`.
