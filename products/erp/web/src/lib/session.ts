// Memory-only access token (frontend-standards §3.7): never
// localStorage. Set by auth-api.ts on sign-in and sign-up; refresh is the
// api's httpOnly cookie, never read here. No token means
// protected routes redirect to sign-in.
let accessToken: string | null = null;
// Generation the installed token belongs to, bound at install
// time (gate 8218407463 finding 1): token and generation are
// only ever read as one snapshot, so a stale tab whose storage
// event has not fired yet can never pair the old identity's
// token with the replacement identity's shared generation.
let tokenGeneration: number | null = null;
// Generation of a token dropped as stale (identity replaced in
// another tab): requests started by this tab before hydration
// re-arms it stay tagged with the dead generation, so their
// 401 neither refreshes with the replacement cookie nor
// expires the replacement session. Cleared on any install.
let invalidatedGeneration: number | null = null;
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
// Identity-replacement pending marker (advisory gate 8219274385
// finding 1): written BEFORE a credential request replaces the
// shared cookie, so other tabs fail closed for refresh even if
// the post-success epoch write and the compensating sign-out
// both fail. Value is an expiry timestamp: a marker abandoned
// by a crashed tab stops blocking after the TTL instead of
// wedging every tab's refresh forever.
const PENDING_KEY = "avuny.session-replacement-pending";
export const REPLACEMENT_PENDING_TTL_MS = 5 * 60_000;

const readPendingExpiry = (): number | null => {
  try {
    const raw = globalThis.localStorage?.getItem(PENDING_KEY);
    if (raw === null || raw === undefined) return null;
    const expiry = Number(raw);
    return Number.isSafeInteger(expiry) && expiry > Date.now()
      ? expiry
      : null;
  } catch {
    return null;
  }
};

/**
 * Mark an identity replacement as in flight. Throws before any
 * credential request if the marker cannot be published: a
 * replacement that cannot fail other tabs closed must not
 * replace the shared cookie at all.
 */
export const beginIdentityReplacement = (): void => {
  assertGenerationPublishable();
  const storage = globalThis.localStorage;
  if (!storage) throw new Error("session generation unavailable");
  const expiry = String(Date.now() + REPLACEMENT_PENDING_TTL_MS);
  storage.setItem(PENDING_KEY, expiry);
  if (storage.getItem(PENDING_KEY) !== expiry) {
    throw new Error("session generation unavailable");
  }
};

/** Whether an identity replacement is pending in any tab. */
export const isIdentityReplacementPending = (): boolean =>
  readPendingExpiry() !== null;

/** Clear the pending marker (best-effort; TTL bounds failure). */
export const endIdentityReplacement = (): void => {
  try {
    globalThis.localStorage?.removeItem(PENDING_KEY);
  } catch {
    // Expiry bounds a marker that cannot be removed.
  }
};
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
      if (accessToken !== null) {
        invalidatedGeneration = tokenGeneration;
      }
      accessToken = null;
      tokenGeneration = null;
    }
  });
}

/**
 * Clear the local session and publish an invalidation epoch.
 * Returns whether the epoch actually published — callers
 * deciding cross-tab safety must not infer publication from
 * the in-memory counter, which advances even when the shared
 * write throws.
 */
export const expireLocalSession = (): boolean => {
  let published = true;
  try {
    bumpGeneration();
  } catch {
    published = false;
  }
  accessToken = null;
  tokenGeneration = null;
  invalidatedGeneration = null;
  return published;
};

export const setAccessToken = (token: string | null): void => {
  if (token === null) {
    // Clearing locally must never fail; generation reads fail
    // closed via storageUnavailable.
    expireLocalSession();
    return;
  }
  // Bind to the generation current at install. Refresh installs
  // use installRefreshedToken instead: binding whatever
  // generation is current after an await could tag the old
  // identity's refreshed token with a replacement generation.
  const generation = readSharedGeneration();
  accessToken = token;
  tokenGeneration = storageUnavailable ? null : generation;
  invalidatedGeneration = null;
};

/**
 * Install a refreshed token only if the shared generation is
 * still the one the refresh started in, checked and bound in
 * one synchronous step (gate 8218407463 finding 1). Returns
 * false — installing nothing — when the identity was replaced
 * while the refresh was in flight or storage is unavailable.
 */
export const installRefreshedToken = (
  token: string,
  expectedGeneration: number | string,
): boolean => {
  const generation = readSharedGeneration();
  if (
    storageUnavailable ||
    generation !== expectedGeneration ||
    readPendingExpiry() !== null
  ) {
    return false;
  }
  accessToken = token;
  tokenGeneration = generation;
  invalidatedGeneration = null;
  return true;
};

/**
 * Sign-in/sign-up success: publish the new epoch and install the
 * token. Called only after the server confirms the credential
 * request, still inside the cookie-writer lock, so a failed
 * sign-in never invalidates other tabs (gate 8205178719 finding
 * 2) and a queued refresh in another tab cannot acquire the lock
 * — and present the new cookie under the old epoch — before the
 * epoch is published. The epoch publishes first: if the write
 * throws, no token is installed locally either.
 */
export const replaceSession = (token: string): void => {
  bumpGeneration();
  accessToken = token;
  tokenGeneration = sessionGeneration;
  invalidatedGeneration = null;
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

export interface SessionSnapshot {
  token: string | null;
  generation: number | string;
}

/**
 * Atomic token+generation snapshot (gate 8218407463 finding 1).
 * The shared generation is read synchronously here, not via the
 * asynchronous storage event: if another tab replaced the
 * identity, this tab's token is stale, is dropped on the spot,
 * and the snapshot stays tagged with the dead generation so a
 * 401 from it can neither refresh with the replacement cookie
 * nor expire the replacement session. A token installed while
 * storage was unavailable (tokenGeneration null) is unbound:
 * it is returned only while storage stays unavailable (refresh
 * already fails closed then); once storage reads again its
 * identity cannot be proven, so it is dropped.
 */
export const getSessionSnapshot = (): SessionSnapshot => {
  const generation = readSharedGeneration();
  if (storageUnavailable) {
    unavailableCounter += 1;
    return {
      token: accessToken,
      generation: `unavailable-${unavailableCounter}`,
    };
  }
  if (accessToken !== null && tokenGeneration !== generation) {
    invalidatedGeneration = tokenGeneration;
    accessToken = null;
    tokenGeneration = null;
  }
  if (
    accessToken === null &&
    invalidatedGeneration !== null &&
    invalidatedGeneration !== generation
  ) {
    return { token: null, generation: invalidatedGeneration };
  }
  // Replacement in flight (or compensation undelivered): keep
  // the token for already-authorised reads, but tag the
  // snapshot with a generation that can never match, so a 401
  // neither refreshes with the replacement cookie nor expires
  // the session. Fail closed until the marker clears/expires.
  const pendingExpiry = readPendingExpiry();
  if (pendingExpiry !== null) {
    return { token: accessToken, generation: `pending-${pendingExpiry}` };
  }
  return { token: accessToken, generation };
};

export const getAccessToken = (): string | null =>
  getSessionSnapshot().token;

export const hasSession = (): boolean => getAccessToken() !== null;
