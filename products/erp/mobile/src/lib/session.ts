import * as SecureStore from "expo-secure-store";

// Body-token session (mobile has no cookies): tokens live in
// expo-secure-store only, never SQLite/AsyncStorage. The kit
// fetch mutator reads the access token synchronously, so an
// in-memory cache mirrors SecureStore: hydrated by
// readAccessToken, updated on save/clear, never persisted
// anywhere else.
import { accessTokenKey, refreshTokenKey } from "./storage-keys";

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

let cachedAccessToken: string | null = null;

export const getCachedAccessToken = (): string | null => cachedAccessToken;

export const clearSession = async (): Promise<void> => {
  // Attempt both deletes even if the first fails, so a partial
  // session never survives a clear.
  const results = await Promise.allSettled([
    SecureStore.deleteItemAsync(accessTokenKey),
    SecureStore.deleteItemAsync(refreshTokenKey),
  ]);
  cachedAccessToken = null;
  const failed = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  if (failed) throw failed.reason;
};

export const saveSession = async (tokens: SessionTokens): Promise<void> => {
  try {
    await SecureStore.setItemAsync(accessTokenKey, tokens.accessToken);
    await SecureStore.setItemAsync(refreshTokenKey, tokens.refreshToken);
  } catch (error) {
    // Atomic from the app's perspective: a partial write must never
    // restore as a session, so clear both keys before rethrowing.
    await clearSession().catch(() => undefined);
    throw error;
  }
  cachedAccessToken = tokens.accessToken;
};

export const readAccessToken = async (): Promise<string | null> => {
  cachedAccessToken = await SecureStore.getItemAsync(accessTokenKey);
  return cachedAccessToken;
};

export const hasSession = async (): Promise<boolean> => {
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(accessTokenKey),
    SecureStore.getItemAsync(refreshTokenKey),
  ]);
  if (accessToken === null || refreshToken === null) {
    // A lone token is an incomplete, unrecoverable session: clear
    // the partial state instead of entering the authenticated shell.
    if (accessToken !== null || refreshToken !== null) {
      await clearSession().catch(() => undefined);
    }
    cachedAccessToken = null;
    return false;
  }
  cachedAccessToken = accessToken;
  return true;
};

// Boot guard decision (pure, tested): a restored session opens the
// tabs shell, no session opens the auth shell. Token validity is
// the api's call on first use (401 -> sign-in), never guessed here.
export const initialRouteForSession = (
  sessionPresent: boolean,
): "/(tabs)" | "/sign-in" => (sessionPresent ? "/(tabs)" : "/sign-in");
