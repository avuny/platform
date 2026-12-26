# packages/sync-client

Reusable sync client engine: identity-scoped outbox, checkpoint pull, mutation drain, conflicts, attachment queue, host port. Product supplies entity registry and host adapter.

Read docs/SPEC.md before any change; it is the pure spec and
must never gain product knowledge. Implementation sequence and
gates: docs/IMPLEMENTATION-PLAN.md. Status: docs/PROGRESS.md.
Single-owner package. Products depend on it; it never imports
from products. Inherits root AGENTS.md and .agents/rules/.
