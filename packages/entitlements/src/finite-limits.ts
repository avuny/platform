/**
 * Finite-only limit vocabulary, migrated from books
 * contracts/entitlement/finite-limits.ts. Divergence, named: the
 * key set is injected by the product register (storage, per-file
 * size and document-quota keys are product seed) instead of the
 * kernel importing document-quota keys (report section 3 FIX).
 * Semantics unchanged: a stored `-1` or a missing value never
 * means "no cap" for these keys; readers treat both as 0.
 */
export function createFiniteOnlyLimitKeys(
  keys: Iterable<string>
): ReadonlySet<string> {
  return new Set(keys)
}

export function isFiniteOnlyLimit(
  key: string,
  finiteOnlyLimitKeys: ReadonlySet<string>
): boolean {
  return finiteOnlyLimitKeys.has(key)
}
