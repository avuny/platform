# Identity

- Every commit is authored as the agent's own `avuny-agent-NNN[bot]`
  identity, never the shared owner account (public repo: commit
  metadata must not publish personal email).
- The PR opener matches the commit author, or carries an
  identity-exception label applied by the coordinator bot.
- Review records count only from bot logins; authors never approve
  their own PR; a new head voids earlier approval.
