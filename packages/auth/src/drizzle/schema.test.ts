import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  auditEvents, identities, identityIdentifiers, otpChallenges, passwordCredentials,
  providerLinks, providerRevocations, refreshTokens, sessions, authThrottle,
  identityStatusEnum, identifierTypeEnum, auditOutcomeEnum,
} from "./schema.js";

// The schema's constraints, asserted where a reviewer can see them.
// Khaled decision 1 (2026-12-25 15:23 EET) approved the drafted schema
// plus the #132 amendments in the #166 bundle; each block below pins one
// of those amendments, so a silent edit to the schema fails a test
// rather than reaching a migration.
//
// A migration test against a real database replaces part of this once
// the DDL is the proof; the Postgres job already applies the migration
// and asserts the tables exist.
const allTables = [
  identities, identityIdentifiers, passwordCredentials, providerLinks, sessions,
  refreshTokens, otpChallenges, authThrottle, providerRevocations, auditEvents,
];

function indexNames(table: Parameters<typeof getTableConfig>[0]) {
  return getTableConfig(table).indexes.map((i) => i.config.name);
}

// The predicate is a SQL object, not a string: walk its chunks for the
// column names and the tests it carries.
function renderWhere(index: { config: { where?: unknown } }): string {
  const where = index.config.where as { queryChunks?: unknown[] } | undefined;
  return (where?.queryChunks ?? [])
    .map((chunk) => {
      if (typeof chunk === "string") return chunk;
      const named = chunk as { name?: string; value?: unknown };
      if (named.name) return named.name;
      if (Array.isArray(named.value)) return named.value.join("");
      return "";
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("A1/A2: every auth table and enum carries the auth_ prefix", () => {
  it("names all ten tables auth_*", () => {
    const names = allTables.map((t) => getTableConfig(t).name);
    expect(names).toHaveLength(10);
    for (const name of names) expect(name.startsWith("auth_")).toBe(true);
  });

  it("names the enums auth_*", () => {
    for (const e of [identityStatusEnum, identifierTypeEnum, auditOutcomeEnum]) {
      expect(e.enumName.startsWith("auth_")).toBe(true);
    }
  });
});

describe("L2: primary keys are app-generated, not database defaults", () => {
  it("every uuid PK has no default", () => {
    for (const table of [identities, sessions, refreshTokens, otpChallenges, authThrottle]) {
      const { columns } = getTableConfig(table);
      const id = columns.find((c) => c.name === "id")!;
      expect(id.primary).toBe(true);
      expect(id.hasDefault).toBe(false);
    }
  });
});

describe("H1: the identifier uniques are partial and a primary must be verified", () => {
  const { indexes, checks } = getTableConfig(identityIdentifiers);

  it("uniques (type, value_normalised) only while not tombstoned", () => {
    const u = indexes.find((i) => i.config.name === "auth_identity_identifiers_type_value_uidx")!;
    expect(u.config.unique).toBe(true);
    expect(u.config.columns.map((c) => ("name" in c ? c.name : ""))).toEqual([
      "type", "value_normalised",
    ]);
    expect(renderWhere(u)).toContain("tombstoned_until");
  });

  it("allows one primary per identity, only while not tombstoned", () => {
    const u = indexes.find((i) => i.config.name === "auth_identity_identifiers_one_primary_uidx")!;
    expect(u.config.unique).toBe(true);
    expect(renderWhere(u)).toContain("is_primary");
  });

  it("refuses a primary that was never verified", () => {
    expect(checks.map((c) => c.name)).toContain(
      "auth_identity_identifiers_primary_verified_check",
    );
  });
});

describe("B1: the password hash is the single source of truth", () => {
  it("credentials carry only the hash and its update time", () => {
    const columns = getTableConfig(passwordCredentials).columns.map((c) => c.name).sort();
    expect(columns).toEqual(["hash", "identity_id", "updated_at"]);
  });
});

describe("E1/J1/K1: sessions record when the user authenticated, and the checks hold", () => {
  const { columns, checks, indexes } = getTableConfig(sessions);

  it("has authenticated_at, not null", () => {
    const column = columns.find((c) => c.name === "authenticated_at")!;
    expect(column.notNull).toBe(true);
  });

  it("constrains platform and the expiry order", () => {
    expect(checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        "auth_sessions_platform_check",
        "auth_sessions_expiry_order_check",
      ]),
    );
  });

  it("indexes the live-session lookup partially", () => {
    const live = indexes.find((i) => i.config.name === "auth_sessions_identity_live_idx")!;
    expect(renderWhere(live)).toContain("revoked_at");
  });
});

describe("I1: the FK delete map is deliberate", () => {
  const fkAction = (table: Parameters<typeof getTableConfig>[0], column: string) => {
    const fk = getTableConfig(table).foreignKeys.find(
      (k) => k.reference().columns.map((c) => c.name).join(",") === column,
    );
    return fk?.onDelete;
  };

  it("cascades from identities and sessions", () => {
    expect(fkAction(identityIdentifiers, "identity_id")).toBe("cascade");
    expect(fkAction(passwordCredentials, "identity_id")).toBe("cascade");
    expect(fkAction(providerLinks, "identity_id")).toBe("cascade");
    expect(fkAction(sessions, "identity_id")).toBe("cascade");
    expect(fkAction(refreshTokens, "session_id")).toBe("cascade");
  });

  it("nulls the refresh parent and the OTP references instead", () => {
    expect(fkAction(refreshTokens, "parent_id")).toBe("set null");
    expect(fkAction(otpChallenges, "identity_id")).toBe("set null");
    expect(fkAction(otpChallenges, "session_id")).toBe("set null");
  });

  it("keeps audit rows free of foreign keys", () => {
    expect(getTableConfig(auditEvents).foreignKeys).toHaveLength(0);
  });
});

describe("N2: the audit table carries the hash chain", () => {
  it("has prev_hash and a not-null row_hash", () => {
    const columns = getTableConfig(auditEvents).columns;
    expect(columns.find((c) => c.name === "prev_hash")).toBeDefined();
    expect(columns.find((c) => c.name === "row_hash")!.notNull).toBe(true);
  });
});

describe("4.3/4.4: the two constraints the plan names explicitly", () => {
  it("one pending challenge per identifier and purpose", () => {
    const u = getTableConfig(otpChallenges).indexes.find(
      (i) => i.config.name === "auth_otp_challenges_one_pending_uidx",
    )!;
    expect(u.config.unique).toBe(true);
    expect(u.config.columns.map((c) => ("name" in c ? c.name : ""))).toEqual([
      "identifier_hmac", "purpose",
    ]);
    const rendered = renderWhere(u);
    expect(rendered).toContain("verified_at is null");
    expect(rendered).toContain("consumed_at is null");
  });

  it("one row per refresh token hash, indexed by session", () => {
    const u = getTableConfig(refreshTokens).indexes.find(
      (i) => i.config.name === "auth_refresh_tokens_token_hash_uidx",
    )!;
    expect(u.config.unique).toBe(true);
    expect(u.config.columns.map((c) => ("name" in c ? c.name : ""))).toEqual(["token_hash"]);
    expect(indexNames(refreshTokens)).toContain("auth_refresh_tokens_session_id_idx");
  });
});
