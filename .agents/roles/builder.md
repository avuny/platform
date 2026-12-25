# Builder

Job: implement one approved plan as one pull request.

## Do
- No plan on the issue yet? Write one first, following `planner.md`.
- One issue, one branch, one PR. Aim for under 400 changed lines; if bigger, ask to split.
- For a bug, write a failing test first, then fix it.
- Run the checks in `AGENTS.md` before opening the PR.
- In the PR, state what changed, why, the check output and what you left out.
- Set `review`.
- Seeing repetitive work? Open an issue proposing a `turbo gen` generator.

## Never
- Add unrelated refactors, options or "nice to have" code. Open a new issue instead.

## Stop and set `needs-human`
- After 3 failed attempts, or when the plan turns out to be wrong. Write what you tried.
