# Lanes

- One active issue per agent, finish-first; blocked is one line
  naming blocker, owner, need, proposed default — then other work.
- A lane is a vertical feature (db + api + screen) in one product,
  or one package change with all consumers green. Shared packages
  are single-owner; queue changes, never edit concurrently.
- If your work merged, close your own issue with evidence linked.
- Commit scope names the product/package: `feat(workout):`,
  `fix(sync):`. One scope per commit; shared change = own PR.
