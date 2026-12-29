// Memory-only access token (frontend-standards §3.7): never
// localStorage. Set by auth-api.ts on sign-in and sign-up; refresh is the
// api's httpOnly cookie, never read here. No token means
// protected routes redirect to sign-in.
let accessToken: string | null = null;
// Session generation: bumped whenever the signed-in identity is
// replaced or cleared (sign-in, sign-up, expiry/sign-out), never
// on refresh. The api-client mutator binds each request to the
// generation it started in, so a delayed request from a previous
// account is never refreshed or replayed under the new identity.
// The generation is shared across tabs (localStorage counter):
// the refresh cookie is origin-shared, so an identity replacement
// in one tab must invalidate in-flight requests in every tab, or
// a delayed request from the old account could refresh with the
// new account's cookie and replay under it (gate 8202890242).
// Only the counter is stored, never the token.
const GENERATION_KEY = "avuny.session-generation";
let sessionGeneration = 0;

let storageUnavailable = false;
let unavailableCounter = 0;

const readSharedGeneration = (): number => {
  try {
    const storage = globalThis.localStorage;
    if (!storage) throw new Error("no localStorage");
    const raw = storage.getItem(GENERATION_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (!Number.isSafeInteger(parsed) || parsed < 0) {
        throw new Error("malformed session generation");
      }
      sessionGeneration = Math.max(sessionGeneration, parsed);
    }
    storageUnavailable = false;
  } catch {
    storageUnavailable = true;
  }
  return sessionGeneration;
};

export const beginIdentityReplacement = (): void => {
  // Publish the new epoch BEFORE the credential request can set
  // the shared cookie, inside the cookie-writer lock: old tabs
  // are invalidated first, so no later write failure can leave
  // them regarding the old epoch as current (gate 8203744196).
  // A failed sign-in after this point leaves other tabs locally
  // signed out — fail-closed, named tradeoff.
  bumpGeneration();
};

export const assertGenerationPublishable = (): void => {
  // Probe before a credential request sets the shared cookie: if
  // the epoch cannot be published, identity replacement must not
  // proceed at all (gate 8203568742).
  const storage = globalThis.localStorage;
  if (!storage) throw new Error("session generation unavailable");
  const probe = `${GENERATION_KEY}.probe`;
  storage.setItem(probe, "1");
  if (storage.getItem(probe) !== "1") {
    throw new Error("session generation unavailable");
  }
  storage.removeItem(probe);
  readSharedGeneration();
  if (storageUnavailable) throw new Error("session generation unavailable");
};

const bumpGeneration = (): void => {
  const current = readSharedGeneration();
  if (storageUnavailable || current >= Number.MAX_SAFE_INTEGER) {
    storageUnavailable = true;
    throw new Error("session generation unavailable");
  }
  sessionGeneration = current + 1;
  try {
    const storage = globalThis.localStorage;
    if (!storage) throw new Error("no localStorage");
    storage.setItem(GENERATION_KEY, String(sessionGeneration));
    // Read back: a write that silently did not publish the epoch
    // leaves other tabs on the old generation (gate 8203349728).
    if (storage.getItem(GENERATION_KEY) !== String(sessionGeneration)) {
      throw new Error("generation write did not publish");
    }
    storageUnavailable = false;
  } catch (error) {
    storageUnavailable = true;
    throw error;
  }
};

// Identity replaced in another tab: drop this tab's token so the
// route guard redirects instead of acting as the old account.
// (The storage event does not fire in the tab that wrote it.)
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === GENERATION_KEY) {
      readSharedGeneration();
      accessToken = null;
    }
  });
}

export const setAccessToken = (token: string | null): void => {
  if (token === null) {
    try {
      bumpGeneration();
    } catch {
      // Clearing locally must never fail; generation reads fail
      // closed via storageUnavailable.
    }
  }
  accessToken = token;
};

/** Sign-in/sign-up: a new identity replaces any previous session. */
export const replaceSession = (token: string): void => {
  bumpGeneration();
  accessToken = token;
};

/** Install token after beginIdentityReplacement published epoch. */
export const installSession = (token: string): void => {
  accessToken = token;
};

export const getSessionGeneration = (): number | string => {
  const generation = readSharedGeneration();
  // Fail closed: without shared storage this tab cannot observe
  // identity replacement in other tabs, so every read is a fresh
  // generation and no request is ever refreshed/replayed across
  // reads (gate 8203108002). Sign-in still works; refresh does not.
  if (storageUnavailable) {
    unavailableCounter += 1;
    return `unavailable-${unavailableCounter}`;
  }
  return generation;
};

export const getAccessToken = (): string | null => accessToken;

export const hasSession = (): boolean => accessToken !== null;
