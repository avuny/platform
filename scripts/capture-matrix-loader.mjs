/**
 * Resolve hook for scripts/generate-capture-manifest-matrix.mjs (#366).
 *
 * The mobile-ui package compiles to ES modules with extensionless relative
 * imports (`./board-manifest`). Its own test runner resolves those; plain Node
 * does not. This maps only extensionless relative specifiers to their `.js`
 * siblings, so the generator can read the real compiled matrix instead of a
 * copy of it. Nothing else is rewritten, and a specifier that resolves on its
 * own is passed through untouched.
 *
 * Registered with `module.register`, which exists across the repository's
 * declared Node range (`>=22`); `module.registerHooks` would need 22.15.
 */
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context)
  } catch (error) {
    if (specifier.startsWith(".") && !/\.[cm]?js$/.test(specifier)) {
      return nextResolve(`${specifier}.js`, context)
    }
    throw error
  }
}
