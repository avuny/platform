# packages/messaging

Universal messaging port + capture sink. API: [README.md](README.md).

Single-owner package. Products depend on it; it never imports from
products, reads no env, and carries no provider SDK. Changes are
their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
