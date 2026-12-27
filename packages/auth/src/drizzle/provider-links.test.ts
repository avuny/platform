import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { hashPassword } from "../crypto/password.js";
import { createAuthService } from "../service.js";
import { createDrizzleAuthStore, uuidv7 } from "./store.js";

// #10 criterion 6: "schema social-ready, no-auto-linking tested".
//
// The closure-evidence pack (issue comment 8111399021) marked this criterion
// met and cited `schema.test.ts`, but that file asserts the schema's shape,
// not this rule: nothing there touches the provider-link unique indexes or
// the no-auto-linking behaviour. Corrected on #10 (8115622955). This file is
// the evidence that was missing, and it proves exactly two things:
//
// 1. the schema refuses the two link shapes that make auto-linking possible -
//    the same provider subject attached to two identities, and one identity
//    holding two links for one provider - plus a provider outside the closed
//    list and a token stored without its key version;
// 2. a real sign-in on an existing email writes no provider link, and the
//    service exposes no provider or linking entry point to write one.
//
// Criterion 6 is therefore only PARTIALLY met by this file, and it says so
// rather than implying otherwise: the schema half is proven directly, the
// no-auto-linking half is not. Password sign-in is the only sign-in flow
// that exists, so what is proven there is that password sign-in creates no
// link - not that a provider sign-in presenting an email that matches an
// existing identity refuses implicit linking. That refusal case lands with
// the S4 provider flow (external review 8115837020 on #247).
//
// Each assertion fails if the thing it guards is removed: drop an index and
// the duplicate inserts below succeed; drop the check and the closed-list
// insert succeeds; wire auto-linking into sign-in and the row count is no
// longer zero.
//
// What this does not prove, said plainly: there is no provider sign-in flow
// yet, so "no auto-linking" here means the rule cannot be reached, not that
// a flow was exercised and refused. When a provider flow lands, its refusal
// case belongs beside these.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

type PgError = { code?: string; constraint?: string };

withDatabase("provider links against Postgres", () => {
  let client: Client;
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle(pool);
    client = new Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await pool.end();
  });

  beforeEach(async () => {
    await client.query(`truncate table
      auth_audit_events, auth_throttle, auth_otp_challenges, auth_refresh_tokens,
      auth_sessions, auth_password_credentials, auth_identity_identifiers, auth_identities
      restart identity cascade`);
  });

  // Identity and link are seeded in one statement: the package's database
  // files are serial (vitest.config.ts), but a single statement cannot be
  // split by anything that runs later either.
  const seedLink = async (
    provider: string,
    subject: string,
    existingIdentityId?: string,
  ): Promise<{ identityId: string }> => {
    const identityId = existingIdentityId ?? uuidv7();
    const linkId = uuidv7();
    if (existingIdentityId) {
      // The identity is already there, so only the link insert runs: one
      // statement, one possible violation, the provider index this case is
      // about. The first version re-inserted the identity in the same
      // statement, which put a primary-key violation and the provider-index
      // violation in one statement - Postgres does not promise which one
      // surfaces, so the green was plan order, not evidence (033 review
      // 6520142275).
      await client.query(
        "insert into auth_provider_links (id, identity_id, provider, subject) values ($1, $2, $3, $4)",
        [linkId, identityId, provider, subject],
      );
      return { identityId };
    }
    await client.query(
      `with identity as (
         insert into auth_identities (id, status, security_version) values ($1, 'active', 1)
       )
       insert into auth_provider_links (id, identity_id, provider, subject)
       values ($2, $1, $3, $4)`,
      [identityId, linkId, provider, subject],
    );
    return { identityId };
  };

  const expectRefusal = async (
    run: () => Promise<unknown>,
    code: string,
    constraint: string,
  ): Promise<void> => {
    let caught: PgError | null = null;
    try {
      await run();
    } catch (error) {
      caught = error as PgError;
    }
    expect(caught, "the database accepted a row it should have refused").not.toBeNull();
    expect(caught?.code).toBe(code);
    expect(caught?.constraint).toBe(constraint);
  };

  it("refuses the same provider subject on a second identity", async () => {
    // This is the index that stops one Google account from ending up
    // attached to two identities, which is what an email-match auto-link
    // would do the first time two identities share an address.
    await seedLink("google", "subject-1");
    await expectRefusal(
      () => seedLink("google", "subject-1"),
      "23505",
      "auth_provider_links_provider_subject_uidx",
    );
  });

  it("refuses a second link for the same identity and provider", async () => {
    const { identityId } = await seedLink("apple", "subject-2");
    await expectRefusal(
      () => seedLink("apple", "subject-3", identityId),
      "23505",
      "auth_provider_links_identity_provider_uidx",
    );
  });

  it("refuses a provider outside the closed list", async () => {
    // A typo'd provider name is a silent account-linking bug (J1), so the
    // column is a closed list rather than free text.
    await expectRefusal(
      () => seedLink("googlemail", "subject-4"),
      "23514",
      "auth_provider_links_provider_check",
    );
  });

  it("refuses a token stored without its key version", async () => {
    const { identityId } = await seedLink("microsoft", "subject-5");
    await expectRefusal(
      () => client.query(
        "update auth_provider_links set token_encrypted = $1 where identity_id = $2",
        ["ciphertext", identityId],
      ),
      "23514",
      "auth_provider_links_token_key_pair_check",
    );
  });

  it("signs in on an existing email without writing a provider link", async () => {
    const store = createDrizzleAuthStore(db as never);
    const service = createAuthService({ store, keys });

    // Shape check only, not evidence: it passes if a linking path arrives
    // under a name this regex misses, so it is a cheap tripwire on the
    // service surface and nothing more. The real guard against auto-linking
    // is the provider-flow refusal case that lands with S4.
    expect(Object.keys(service).filter((name) => /provider|link/i.test(name))).toEqual([]);

    const identityId = uuidv7();
    const identifier = "link-check@example.com";
    const password = "correct horse battery staple";
    await client.query(
      "insert into auth_identities (id, status, security_version) values ($1, 'active', 1)",
      [identityId],
    );
    await client.query(
      `insert into auth_identity_identifiers
         (id, identity_id, type, value_normalised, is_primary, verified_at)
       values ($1, $2, 'email', $3, true, now())`,
      [uuidv7(), identityId, identifier],
    );
    await client.query(
      "insert into auth_password_credentials (identity_id, hash) values ($1, $2)",
      [identityId, await hashPassword(password)],
    );

    const signedIn = await service.signIn({
      identifier, password, platform: "web", ip: null, userAgent: null,
    });
    expect(signedIn.ok).toBe(true);

    const links = await client.query("select count(*)::int as n from auth_provider_links");
    expect(links.rows[0].n).toBe(0);
  });
});
