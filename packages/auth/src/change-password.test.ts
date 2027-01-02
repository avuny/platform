import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { createAuthService, type AuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";

// S3 criterion 1: "change revokes others, same transaction". The
// transaction is proved against Postgres in the drizzle race suite;
// these cases fix the decisions around it - the refusal for a wrong
// current password, the 422 for a weak new one coming first, and the
// caller's own session surviving a successful change while the others do
// not.
//
// These run against the in-memory store, not the routes: the route file
// imports the workspace `@avuny/hono` package, which only resolves after
// a build, so the HTTP surface is exercised by the route tests in CI.

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const identifier = "change-password@example.com";
const password = "correct-horse-9";
const newPassword = "another-horse-9";
const nextPassword = "third-horse-9";

async function setup() {
  const mem = createMemoryAuthStore();
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash: await hashPassword(password),
  });
  const clock = { at: new Date("2026-12-25T10:00:00Z") };
  const service = createAuthService({ store: mem.store, keys, now: () => clock.at });
  return { mem, service, clock };
}

async function signIn(
  service: Awaited<ReturnType<typeof setup>>["service"],
  platform: "web" | "mobile" = "web",
) {
  const result = await service.signIn({
    identifier, password, platform, ip: null, userAgent: null,
  });
  if (!result.ok) throw new Error(`sign-in failed: ${result.error}`);
  return result.data;
}


// #424: protected services take the proven caller, not a token. Tests prove
// the caller the way route middleware does, through requireAuth.
async function callerOf(
  service: Pick<AuthService, "requireAuth">,
  accessToken: string,
) {
  const result = await service.requireAuth(accessToken);
  if (!result.ok) throw new Error(`requireAuth failed: ${result.error}`);
  return result.data;
}

describe("change password (S3 criterion 1)", () => {
  it("refuses a wrong current password and leaves the password alone", async () => {
    const { service } = await setup();
    const signedIn = await signIn(service);

    const result = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: "not-the-password",
      newPassword,
      ip: null,
      userAgent: null,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("INVALID_CURRENT_PASSWORD");

    // The old password still signs in, so nothing was written.
    const again = await service.signIn({
      identifier, password, platform: "web", ip: null, userAgent: null,
    });
    expect(again.ok).toBe(true);
  });

  it("answers WEAK_PASSWORD before it verifies the current one", async () => {
    const { service } = await setup();
    const signedIn = await signIn(service);

    // Wrong current password AND a weak new one: D-AUTH-05 validates
    // before any proof is consumed, so the weak password is the answer.
    const result = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: "also-wrong",
      newPassword: "short",
      ip: null,
      userAgent: null,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("WEAK_PASSWORD");
  });

  it("revokes the other sessions, keeps the caller's, and the new password signs in", async () => {
    const { service } = await setup();
    const first = await signIn(service, "web");
    const second = await signIn(service, "mobile");

    const result = await service.changePassword({
      caller: await callerOf(service, first.accessToken),
      currentPassword: password,
      newPassword,
      ip: null,
      userAgent: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.revoked).toBe(1);

    // The caller's session still works: a password change must not sign
    // the person out of the device they are holding.
    const stillThere = await service.listSessions(await callerOf(service, first.accessToken));
    expect(stillThere.ok).toBe(true);

    // The other session is gone: requireAuth - the middleware check -
    // refuses it, so no caller is ever proven for it.
    const revoked = await service.requireAuth(second.accessToken);
    expect(revoked.ok).toBe(false);

    // And the password really changed.
    const oldSignIn = await service.signIn({
      identifier, password, platform: "web", ip: null, userAgent: null,
    });
    expect(oldSignIn.ok).toBe(false);
    const newSignIn = await service.signIn({
      identifier, password: newPassword, platform: "web", ip: null, userAgent: null,
    });
    expect(newSignIn.ok).toBe(true);
  });
});

describe("the current password check is throttled and audited", () => {
  it("caps repeated wrong current passwords and audits each attempt", async () => {
    // Before this the check was neither capped nor always logged: a weak
    // new password was refused before the check, so even the failure audit
    // was skipped, and a strong one allowed unlimited guesses at one scrypt
    // each.
    const { mem, service } = await setup();
    const signedIn = await signIn(service);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = await service.changePassword({
        caller: await callerOf(service, signedIn.accessToken),
        currentPassword: "not-the-password",
        newPassword,
        ip: null,
        userAgent: null,
      });
      expect(wrong.ok).toBe(false);
      if (wrong.ok) return;
      expect(wrong.error).toBe("INVALID_CURRENT_PASSWORD");
    }

    // The next attempt is refused before any password is verified.
    const capped = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: password,
      newPassword,
      ip: null,
      userAgent: null,
    });
    expect(capped.ok).toBe(false);
    if (capped.ok) return;
    expect(capped.error).toBe("TOO_MANY_ATTEMPTS");

    // Five failure audit rows, so an operator can see the attempts, and one
    // more for the capped refusal itself: a throttled caller must not leave
    // no trace at all.
    const failures = mem.audit.filter(
      (event) => event.eventType === "auth.password_changed" && event.outcome === "failure",
    );
    expect(failures.length).toBeGreaterThanOrEqual(5);
    const throttled = failures.filter(
      (event) => (event.metadata as { reason?: string } | undefined)?.reason === "throttled",
    );
    expect(throttled).toHaveLength(1);
  });

  it("does not spend the cap on a weak new password", async () => {
    // A weak new password is refused before the current password is looked
    // at, so it is not a guess and must not consume a reservation. Reserved
    // before the weak check, five typos in the new password would lock the
    // caller out and the capped answer would be 429 for a request that never
    // verified anything.
    const { mem, service } = await setup();
    const signedIn = await signIn(service);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const weak = await service.changePassword({
        caller: await callerOf(service, signedIn.accessToken),
        currentPassword: password,
        newPassword: "short",
        ip: null,
        userAgent: null,
      });
      expect(weak.ok).toBe(false);
      if (weak.ok) return;
      expect(weak.error).toBe("WEAK_PASSWORD");
    }

    // The cap is untouched: a real guess is still a guess, not a refusal.
    const wrong = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: "not-the-password",
      newPassword,
      ip: null,
      userAgent: null,
    });
    expect(wrong.ok).toBe(false);
    if (wrong.ok) return;
    expect(wrong.error).toBe("INVALID_CURRENT_PASSWORD");

    // And once the cap is full, a weak new password still answers 422 rather
    // than 429: D-AUTH-05 holds whatever else is wrong with the request.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await service.changePassword({
        caller: await callerOf(service, signedIn.accessToken),
        currentPassword: "not-the-password",
        newPassword,
        ip: null,
        userAgent: null,
      });
    }
    const capped = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: password,
      newPassword,
      ip: null,
      userAgent: null,
    });
    expect(capped.ok).toBe(false);
    if (capped.ok) return;
    expect(capped.error).toBe("TOO_MANY_ATTEMPTS");

    const weakAtCap = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: password,
      newPassword: "short",
      ip: null,
      userAgent: null,
    });
    expect(weakAtCap.ok).toBe(false);
    if (weakAtCap.ok) return;
    expect(weakAtCap.error).toBe("WEAK_PASSWORD");
    const weakRefusals = mem.audit.filter(
      (event) => event.eventType === "auth.password_changed" &&
        (event.metadata as { reason?: string } | undefined)?.reason === "weak_password",
    );
    expect(weakRefusals.length).toBeGreaterThanOrEqual(6);
  });

  it("audits the weak-password refusal instead of answering it silently", async () => {
    const { mem, service } = await setup();
    const signedIn = await signIn(service);

    const weak = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: password,
      newPassword: "short",
      ip: null,
      userAgent: null,
    });
    expect(weak.ok).toBe(false);
    if (weak.ok) return;
    expect(weak.error).toBe("WEAK_PASSWORD");

    const audited = mem.audit.filter(
      (event) => event.eventType === "auth.password_changed" &&
        event.outcome === "failure" &&
        (event.metadata as { reason?: string } | undefined)?.reason === "weak_password",
    );
    expect(audited).toHaveLength(1);
  });
});

describe("a correct password is not charged against the cap", () => {
  it("gives the reservation back on success, so the next wrong attempt is 403", async () => {
    // Four wrong attempts spend four of the five; a successful change gives
    // its own reservation back, so the next wrong attempt is still 403. If
    // the release is deleted the counter keeps climbing and this case walks
    // into 429 with the right password in hand.
    const { service } = await setup();
    const signedIn = await signIn(service);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const wrong = await service.changePassword({
        caller: await callerOf(service, signedIn.accessToken),
        currentPassword: "not-the-password",
        newPassword,
        ip: null,
        userAgent: null,
      });
      expect(wrong.ok).toBe(false);
      if (wrong.ok) return;
      expect(wrong.error).toBe("INVALID_CURRENT_PASSWORD");
    }

    const changed = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: password,
      newPassword: nextPassword,
      ip: null,
      userAgent: null,
    });
    expect(changed.ok).toBe(true);

    const afterSuccess = await service.changePassword({
      caller: await callerOf(service, signedIn.accessToken),
      currentPassword: "not-the-password",
      newPassword: nextPassword,
      ip: null,
      userAgent: null,
    });
    expect(afterSuccess.ok).toBe(false);
    if (afterSuccess.ok) return;
    expect(afterSuccess.error).toBe("INVALID_CURRENT_PASSWORD");
  });
});

describe("change password races a concurrent change (service level)", () => {
  it("refuses a change whose version moved between the read and the write", async () => {
    // The version has to be captured before the password check. Read
    // afterwards, this request adopts whatever version the concurrent
    // writer left behind, its conditional bump matches, and it overwrites
    // that writer's password - the interleaving review 005 found at the
    // previous head.
    //
    // The bump below is done with setIdentityStatus(active), which raises
    // security_version without revoking any session. That matters: a real
    // concurrent change or reset also kills the caller's session, so the
    // keep-session check would refuse first and the version guard would
    // never be reached. This is the case the guard exists for - a version
    // that moved while the caller's session stayed live.
    const { mem, service } = await setup();
    const caller = await signIn(service, "web");
    const session = await mem.store.getSession(caller.sessionId);
    expect(session).not.toBeNull();
    const before = await mem.store.getPasswordHash(session!.identityId);
    expect(before).not.toBeNull();

    const racing = {
      ...mem.store,
      async getPasswordHash(identityId: string) {
        await mem.store.setIdentityStatus(identityId, "active", new Date("2026-12-25T10:05:00Z"));
        return before;
      },
    };
    const racingService = createAuthService({
      store: racing as typeof mem.store,
      keys,
      now: () => new Date("2026-12-25T10:05:00Z"),
    });

    const result = await racingService.changePassword({
      caller: await callerOf(service, caller.accessToken),
      currentPassword: password,
      newPassword,
      ip: null,
      userAgent: null,
    });

    // Refused, and nothing written: the old password still signs in and
    // the new one does not.
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("UNAUTHENTICATED");
    const oldSignIn = await service.signIn({
      identifier, password, platform: "web", ip: null, userAgent: null,
    });
    expect(oldSignIn.ok).toBe(true);
    const newSignIn = await service.signIn({
      identifier, password: newPassword, platform: "web", ip: null, userAgent: null,
    });
    expect(newSignIn.ok).toBe(false);
  });
});
