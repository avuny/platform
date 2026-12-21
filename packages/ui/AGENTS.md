# packages/ui

Shared components and role names (`bg-primary`, `text-foreground`), no values. Runtime user themes swap CSS variables; AA contrast validation before offering choices.

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
