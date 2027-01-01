import { createFetchMutator } from "@avuny/api-client/mutator";
import { getCachedAccessToken } from "./session";

// Host wiring for the generated erp/api client (#36 mobile auth
// swap on the #50 kit): the kit mutator owns envelope/error
// normalisation; this host injects the absolute api origin and
// the SecureStore-backed access token (sync cache in session.ts,
// the mutator never awaits storage per request). Origin ruling
// (coordinator, Fleet Sync #6 2026-12-23): EXPO_PUBLIC_API_ORIGIN
// env, unset keeps auth.notConfigured, no production URL in repo.
export const getApiOrigin = (): string | null => {
  const origin = process.env.EXPO_PUBLIC_API_ORIGIN?.trim();
  return origin ? origin : null;
};

export const customInstance = createFetchMutator({
  baseUrl: getApiOrigin() ?? "",
  getAccessToken: getCachedAccessToken,
  // The auth routes classify a request without this header as web
  // and strip refreshToken from the JSON body (cookie shape); the
  // mobile adapter needs both body tokens (gate F1, PR #179).
  hostHeaders: { "x-client-platform": "mobile" },
});
