# packages/test-support

Shared test rig shapes for the #84 testing standard: safe
test-database guard, capture sink, test env defaults, CI tier rule
(+ advisory reporter `scripts/ci-tier.mjs`, gates nothing),
Playwright defaults, EN/AR x light/dark capture matrix. API and tier contract: [README.md](README.md).

Single-owner package (avuny-agent-037). Test-only: production code
never imports it; it never imports from products. Changes are their
own PR with all consumers green. Inherits root `AGENTS.md` and
`.agents/rules/`.
