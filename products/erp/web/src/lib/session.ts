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
let sessionGeneration = 0;

export const setAccessToken = (token: string | null): void => {
  if (token === null) sessionGeneration += 1;
  accessToken = token;
};

/** Sign-in/sign-up: a new identity replaces any previous session. */
export const replaceSession = (token: string): void => {
  sessionGeneration += 1;
  accessToken = token;
};

export const getSessionGeneration = (): number => sessionGeneration;

export const getAccessToken = (): string | null => accessToken;

export const hasSession = (): boolean => accessToken !== null;
