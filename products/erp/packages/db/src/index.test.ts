import { describe, expect, it } from "vitest";
import {
  auditEvents, authThrottle, identities, identityIdentifiers,
  otpChallenges, passwordCredentials, providerLinks, providerRevocations,
  refreshTokens, sessions, jobs, outboxEvents,
} from "./index.js";

// Schema draft shape (plan section 6). Migration + empty-DB apply
// proof lands after Khaled approves the schema (gate).
describe("erp-db auth schema re-export", () => {
  it("exposes every plan section 6 table, social-ready", () => {
    for (const table of [
      identities, identityIdentifiers, passwordCredentials, providerLinks,
      sessions, refreshTokens, otpChallenges, authThrottle,
      providerRevocations, auditEvents,
    ]) {
      expect(table).toBeDefined();
    }
    expect(providerLinks.provider).toBeDefined();
    expect(providerLinks.subject).toBeDefined();
    expect(refreshTokens.parentId).toBeDefined();
    expect(identities.securityVersion).toBeDefined();
  });

  it("exposes the jobs queue + outbox tables (#140 slice 11C1)", () => {
    expect(jobs).toBeDefined();
    expect(outboxEvents).toBeDefined();
    expect(jobs.fencingToken).toBeDefined();
    expect(outboxEvents.idempotencyKey).toBeDefined();
  });
});
