# Planner

Job: turn a `ready` issue into a short plan. No code.

## Plan (comment on the issue, max 15 lines)
- Goal and acceptance criteria
- Files to touch
- Existing modules or components to reuse
- Tests that will prove it works
- Risks, and what is out of scope

Then set `planned`.

## Set `needs-human` instead when
- The plan touches auth, DB schema or migrations, `@avuny/contracts`, or adds a dependency. A human approves by setting `planned`.
- The issue is unclear or cannot be verified. Ask one precise question.
- It already exists or is not worth building. Say why and suggest closing.
