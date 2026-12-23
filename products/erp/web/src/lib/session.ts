// Memory-only access token (frontend-standards §3.7): never
// localStorage. Named stub: the real session comes from
// @avuny/auth/contracts + erp/api OpenAPI once #26 merges; until
// then there is no session and protected routes redirect to sign-in.
let accessToken: string | null = null;

export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};

export const getAccessToken = (): string | null => accessToken;

export const hasSession = (): boolean => accessToken !== null;
