import * as SecureStore from "expo-secure-store";

// Body-token session (mobile has no cookies): tokens live in
// expo-secure-store only, never SQLite/AsyncStorage. The kit
// fetch mutator reads the access token synchronously, so an
// in-memory cache mirrors SecureStore: hydrated by
// readAccessToken, updated on save/clear, never persisted
// anywhere else.
// expo-secure-store accepts only alphanumeric characters, ".", "-" and "_"
// in a key; anything else makes setItemAsync throw and getItemAsync fail.
// These keys used to carry ":" and every write failed silently, so nothing
// persisted: no locale, no theme mode, and no session. The capture harness
// found it - the Arabic cell switched language, restarted, and came back in
// English (run 52179127535).
const accessTokenKey = "erp-mobile.access-token";
const refreshTokenKey = "erp-mobile.refresh-token";

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

let cachedAccessToken: string | null = null;

export const getCachedAccessToken = (): string | null => cachedAccessToken;

export const saveSession = async (tokens: SessionTokens): Promise<void> => {
  await SecureStore.setItemAsync(accessTokenKey, tokens.accessToken);
  await SecureStore.setItemAsync(refreshTokenKey, tokens.refreshToken);
  cachedAccessToken = tokens.accessToken;
};

export const readAccessToken = async (): Promise<string | null> => {
  cachedAccessToken = await SecureStore.getItemAsync(accessTokenKey);
  return cachedAccessToken;
};

export const clearSession = async (): Promise<void> => {
  await SecureStore.deleteItemAsync(accessTokenKey);
  await SecureStore.deleteItemAsync(refreshTokenKey);
  cachedAccessToken = null;
};

export const hasSession = async (): Promise<boolean> =>
  (await readAccessToken()) !== null;

// Boot guard decision (pure, tested): a restored session opens the
// tabs shell, no session opens the auth shell. Token validity is
// the api's call on first use (401 -> sign-in), never guessed here.
export const initialRouteForSession = (
  sessionPresent: boolean,
): "/(tabs)" | "/sign-in" => (sessionPresent ? "/(tabs)" : "/sign-in");
