import { describe, expect, it } from "vitest";
import { createAuthRoutes } from "./hono.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";
import { createSignUpRoutes } from "./signup/routes.js";
import { createSignUpService } from "./signup/service.js";
import { createMemorySignUpStore } from "./signup/testing.js";
import { createOtpService } from "./otp/service.js";
import { createMemoryOtpStore } from "./otp/testing.js";
import { hashPassword } from "./crypto/password.js";

// Plan 4.6 parity. Sign-in and sign-up both set the refresh cookie, and
// they set it through one helper (./cookies.ts). This file exists to try
// to break that: it compares the attribute sets the two routes actually
// emit, so a future edit to either path that changes a single attribute
// fails here rather than in a browser that silently drops the cookie.
const keys = {
  identifierHmacKey: "test-identifier-key",
  keyVersion: 1,
  accessTokenKey: "test-access-token-key",
  accessTokenKid: "a1",
  otpSecret: "test-otp-secret",
  proofSecret: "test-proof-secret",
  proofKid: "p1",
} as const;

const password = "correct-horse-9";
const identifier = "parity@example.com";

type CookieOptions = Parameters<typeof createAuthRoutes>[1];

async function setup(options: CookieOptions = {}) {
  // These cases send an Origin header. The Origin check is closed by
  // default now, so a case that is not exercising it opts out explicitly;
  // the cases that do exercise it pass their own allowlist.
  const authMem = createMemoryAuthStore();
  const passwordHash = await hashPassword(password);
  authMem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash,
  });
  const clock = { at: new Date("2026-12-24T10:00:00Z") };
  const now = () => clock.at;
  const authService = createAuthService({ store: authMem.store, keys, now });
  const routeOptions = { allowAnyOrigin: true, ...options };
  const signInApp = createAuthRoutes(authService, routeOptions);

  const otpMem = createMemoryOtpStore();
  const signupMem = createMemorySignUpStore({ challenges: otpMem.challenges });
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const signUpService = createSignUpService({ store: signupMem.store, keys, now });
  const signUpApp = createSignUpRoutes(signUpService, routeOptions);

  /** The cookie line a route actually emitted, as name + attribute map. */
  function cookieOf(res: Response): { name: string; value: string; attrs: Map<string, string | true> } {
    const line = (res.headers.get("set-cookie") ?? "").split(";").map((p) => p.trim());
    expect(line[0]).toBeTruthy();
    const [name, value] = line[0].split("=");
    const attrs = new Map<string, string | true>();
    for (const part of line.slice(1)) {
      const [k, v] = part.split("=");
      attrs.set(k.toLowerCase(), v ?? true);
    }
    return { name, value, attrs };
  }

  async function signInCookie(): Promise<ReturnType<typeof cookieOf>> {
    const res = await signInApp.request("/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://erp.example.com" },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return cookieOf(res);
  }

  async function signUpCookie(destination = "fresh@example.com"): Promise<ReturnType<typeof cookieOf>> {
    const issued = await otp.issue({ purpose: "SIGN_UP", identifier: destination, ip: null, userAgent: "test" });
    if (!issued.ok) throw new Error(issued.error);
    const verified = await otp.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip: null, userAgent: "test",
    });
    if (!verified.ok) throw new Error(verified.error);
    const res = await signUpApp.request("/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://erp.example.com" },
      body: JSON.stringify({
        verificationToken: verified.data.verificationToken, identifier: destination, password,
      }),
    });
    expect(res.status).toBe(201);
    return cookieOf(res);
  }

  return { signInCookie, signUpCookie };
}

describe("sign-in and sign-up set the same refresh cookie (plan 4.6)", () => {
  it("emits identical names and attribute sets under the default options", async () => {
    const { signInCookie, signUpCookie } = await setup();
    const signIn = await signInCookie();
    const signUp = await signUpCookie();
    expect(signUp.name).toBe(signIn.name);
    expect(signUp.name).toBe("refresh_token");
    // Whole attribute map, not a field at a time: any drift in either
    // route shows up as a difference here.
    expect(Object.fromEntries(signUp.attrs)).toEqual(Object.fromEntries(signIn.attrs));
    expect(signIn.attrs.get("path")).toBe("/auth");
    expect(signIn.attrs.get("httponly")).toBe(true);
  });

  it("agrees under SameSite=None, where Secure becomes mandatory", async () => {
    const { signInCookie, signUpCookie } = await setup({ cookieSameSite: "none" });
    const signIn = await signInCookie();
    const signUp = await signUpCookie();
    expect(Object.fromEntries(signUp.attrs)).toEqual(Object.fromEntries(signIn.attrs));
    expect(signIn.attrs.get("samesite")).toBe("None");
    expect(signIn.attrs.get("secure")).toBe(true);
  });

  it("agrees under SameSite=Strict and an explicit domain", async () => {
    const { signInCookie, signUpCookie } = await setup({
      cookieSameSite: "strict", cookieDomain: "erp.example.com", nodeEnv: "production",
    });
    const signIn = await signInCookie();
    const signUp = await signUpCookie();
    expect(Object.fromEntries(signUp.attrs)).toEqual(Object.fromEntries(signIn.attrs));
    expect(signIn.attrs.get("samesite")).toBe("Strict");
    expect(signIn.attrs.get("domain")).toBe("erp.example.com");
  });

  it("is not Secure in an explicit development environment, on either route", async () => {
    // The failure this guards: one route hardcoding Secure true (or false)
    // while the other follows the option.
    const { signInCookie, signUpCookie } = await setup({ nodeEnv: "development" });
    const signIn = await signInCookie();
    const signUp = await signUpCookie();
    expect(Object.fromEntries(signUp.attrs)).toEqual(Object.fromEntries(signIn.attrs));
    expect(signIn.attrs.has("secure")).toBe(false);
  });

  it("is Secure in staging and with no NODE_ENV at all, on either route", async () => {
    // 6A fail-closed: an unset or non-development NODE_ENV used to send
    // the auth cookie without Secure over HTTPS.
    for (const nodeEnv of ["staging", undefined]) {
      const { signInCookie, signUpCookie } = await setup({ nodeEnv });
      const signIn = await signInCookie();
      const signUp = await signUpCookie();
      expect(Object.fromEntries(signUp.attrs)).toEqual(Object.fromEntries(signIn.attrs));
      expect(signIn.attrs.get("secure")).toBe(true);
    }
  });
});
