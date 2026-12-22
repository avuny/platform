import * as SecureStore from "expo-secure-store";

// Body-token session (mobile has no cookies): tokens live in
// expo-secure-store only, never SQLite/AsyncStorage. Named stub:
// the real session comes from @avuny/auth/contracts + erp/api
// OpenAPI once #26 merges; until then there is no session and the
// auth shell reports not-configured.
const accessTokenKey = "erp-mobile:access-token";
const refreshTokenKey = "erp-mobile:refresh-token";

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

export const saveSession = async (tokens: SessionTokens): Promise<void> => {
  await SecureStore.setItemAsync(accessTokenKey, tokens.accessToken);
  await SecureStore.setItemAsync(refreshTokenKey, tokens.refreshToken);
};

export const readAccessToken = (): Promise<string | null> =>
  SecureStore.getItemAsync(accessTokenKey);

export const clearSession = async (): Promise<void> => {
  await SecureStore.deleteItemAsync(accessTokenKey);
  await SecureStore.deleteItemAsync(refreshTokenKey);
};

export const hasSession = async (): Promise<boolean> =>
  (await readAccessToken()) !== null;
