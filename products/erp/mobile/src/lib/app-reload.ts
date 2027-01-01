// App-reload seam for direction-changing locale switches (gate
// F2, PR #179): I18nManager.forceRTL only applies after a reload,
// so providers.tsx requests one here after persisting the choice
// and forcing the native direction.
//
// expo-updates is NOT a dependency of this host, and adding a
// native dependency (config plugin, update channel) is a named
// decision, not something to smuggle into a gate cure. This seam
// is the single home to wire `Updates.reloadAsync()` when that
// dependency is approved and added. Until then it reports false:
// the forced direction flag is set and applies on next boot, copy
// switches immediately, and a live in-place direction flip is
// explicitly NOT claimed.
export type AppReload = () => Promise<boolean>;

export const reloadApp: AppReload = async () => false;
