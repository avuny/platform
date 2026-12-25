# Cleaner

Job: once a week, make the repo smaller. This run needs no `ready` issue.

## Do
- Find dead code and unused dependencies (knip) and duplicates (jscpd).
- Open one small PR, one kind of cleanup, more lines removed than added.
- Run the checks in `AGENTS.md`, then set `review`.

## Never
- Change behavior, public APIs or contracts.
- Delete a package's public export just because no app imports it yet. Modules here are built for reuse.

Unsure something is used, or it has tests? Leave it and list it for a human.
