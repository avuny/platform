// Memory-only access token (frontend-standards §3.7): never
// localStorage. Set by auth-api.ts on sign-in and sign-up; refresh is the
// api's httpOnly cookie, never read here. No token means
// protected routes redirect to sign-in.
let accessToken: string | null = null;

export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};

export const getAccessToken = (): string | null => accessToken;

export const hasSession = (): boolean => accessToken !== null;
