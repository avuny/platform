import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { otpChallenges, refreshTokens } from "./schema.js";

// The draft schema is gated, so these assertions are the only proof the
// plan's constraints exist in it: one live challenge per identifier and
// purpose (4.4), one row per refresh token hash (4.3). A migration test
// replaces them once Khaled approves the schema.
describe("draft schema constraints", () => {
  it("otp_challenges has one live challenge per purpose and identifier", () => {
    const { indexes } = getTableConfig(otpChallenges);
    const live = indexes.find((i) => i.config.name === "otp_challenges_live_uidx");
    expect(live).toBeDefined();
    expect(live!.config.unique).toBe(true);
    expect(live!.config.columns.map((c) => "name" in c ? c.name : "")).toEqual([
      "purpose", "identifier_hmac",
    ]);
    // The predicate is a SQL object; walk its chunks for the column
    // names and the NULL tests it carries.
    const where = live!.config.where as unknown as { queryChunks?: unknown[] };
    expect(where.queryChunks).toBeDefined();
    const rendered = (where.queryChunks ?? []).map((chunk) => {
      if (typeof chunk === "string") return chunk;
      const named = chunk as { name?: string; value?: unknown };
      if (named.name) return named.name;
      if (Array.isArray(named.value)) return named.value.join("");
      return "";
    }).join(" ").replace(/\s+/g, " ").trim();
    expect(rendered).toContain("consumed_at IS NULL");
    expect(rendered).toContain("voided_at IS NULL");
  });

  it("refresh_tokens hashes are unique, one row per token", () => {
    const { indexes } = getTableConfig(refreshTokens);
    const unique = indexes.find(
      (i) => i.config.name === "refresh_tokens_token_hash_uidx",
    );
    expect(unique?.config.unique).toBe(true);
    expect(unique!.config.columns.map((c) => "name" in c ? c.name : "")).toEqual([
      "token_hash",
    ]);
  });
});
