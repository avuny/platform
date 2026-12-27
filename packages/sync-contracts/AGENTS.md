# packages/sync-contracts

Wire contract for reusable sync: envelope, schemas, error taxonomy, registry types. Imports only a schema library; client and server both depend on it, neither depends on the other.

Read docs/SPEC.md before any change; it is the pure spec and
must never gain product knowledge. Implementation sequence and
gates: docs/IMPLEMENTATION-PLAN.md. Status: docs/PROGRESS.md.
Single-owner package. Products depend on it; it never imports
from products. Inherits root AGENTS.md and .agents/rules/.
