# Identity

> Amendments below are dated 2026-12-27 and approved
> (decision 16, Khaled 2026-12-27 21:23 EET own voice); effective
> on landing. Existing identity practice governs until
> this lands; sibling parts effective when their PR lands
> (#256, #257 before #255, then #258–#264).

- Every commit is authored as the agent's own `avuny-agent-NNN[bot]`
  identity, never the shared owner account (public repo: commit
  metadata must not publish personal email).
- Every seat — coordinator included — acts under its own bot
  identity (its own GitHub App), never the owner's login and
  never a shared token. Delegated voice is labelled as
  delegation; an owner ruling is cited with the owner's own
  message and timestamp, never paraphrased into existence.
- The PR opener matches the commit author. Approved
  abolition (decision 16; effective on landing):
  the identity-exception label is abolished as routine — an
  exception is a named defect with an owner and a fix date,
  not a label the coordinator applies to keep work moving.
  Until this lands, the existing exception practice and
  its label remain as they are; on landing the abolition
  applies.
- Identity confusion is a defect class, not a clerical
  error: posting, committing, reviewing or merging as
  another seat or as the owner invalidates the action's
  attribution. Any action not attributable to one seat did
  not happen; re-do it under the correct identity and name
  the confusion where the original action was recorded.
- Least-privilege App permissions per seat; no seat holds a
  credential that lets it act as another seat or waive its
  own gate (see `25-security.md`).
- Review records count only from bot logins; authors never approve
  their own PR; a new head voids earlier approval.
