/**
 * Injected product module registry (report section 3 FIX): the kernel
 * is generic over the product register instead of importing erp
 * PRODUCT_MODULES. A product supplies its keys plus the facts the
 * resolver/trial logic needs; labels, soft dependencies and catalog
 * display data stay product seed.
 */
export interface ModuleSpec<K extends string = string> {
  /** Modules that must be entitled/enabled for this one to work. */
  dependsOn: readonly K[]
  /** Can the organization owner switch it off while entitled? */
  switchable: boolean
  /** On for a new organization unless onboarding says otherwise. */
  defaultOn: boolean
}

export interface ModuleRegistry<K extends string = string> {
  keys: readonly K[]
  modules: Readonly<Record<K, ModuleSpec<K>>>
}
