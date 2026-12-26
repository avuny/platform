# packages/sync-server

Reusable sync server kernel: mutation intake, idempotency, pull/bootstrap, conflict store, attachments, audit, reconciliation, streaming token. Product supplies adapter ports.

Read docs/SPEC.md before any change; it is the pure spec and
must never gain product knowledge. Implementation sequence and
gates: docs/IMPLEMENTATION-PLAN.md. Status: docs/PROGRESS.md.
Single-owner package. Products depend on it; it never imports
from products. Inherits root AGENTS.md and .agents/rules/.
