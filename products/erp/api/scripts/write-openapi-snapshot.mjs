// Committed OpenAPI snapshot (issue #50, coordinator ruling
// 2026-12-23): the generation input and reviewable contract diff
// for Orval clients. Built from the app factory with stub deps —
// no DB, no server boot, no secrets (placeholder keys below never
// sign anything; only the document shape is read). Output bytes
// are stable: keys sorted recursively, 2-space indent.
// Regenerate via root `pnpm codegen`; CI drift step fails on diff.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createMemoryAuthStore, createMemoryDelivery, createMemoryOtpStore,
  createMemorySignUpStore,
} from "@avuny/auth/testing";
import { createErpApiApp } from "../dist/app.js";

// Stub OTP/sign-up deps in the same commit as the mount (issue #83,
// coordinator routing 8027748805) so the snapshot carries all seven
// auth paths; the sign-up stub shares the OTP stub's challenge map.
const otpMem = createMemoryOtpStore();
const { app } = createErpApiApp(
  {
    store: createMemoryAuthStore().store,
    keys: {
      identifierHmacKey: "openapi-snapshot-stub",
      keyVersion: 1,
      accessTokenKey: "openapi-snapshot-stub",
      accessTokenKid: "snapshot",
    },
  },
  {},
  {
    otpStore: otpMem.store,
    signUpStore: createMemorySignUpStore({ challenges: otpMem.challenges }).store,
    delivery: createMemoryDelivery().delivery,
    keys: {
      otpSecret: "openapi-snapshot-stub",
      keyVersion: 1,
      proofSecret: "openapi-snapshot-stub",
      proofKid: "snapshot",
    },
  },
  // Docs gated off by default (#162 7B); snapshot generation is
  // the explicit opt-in consumer.
  { docsEnabled: true },
);

const res = await app.request("/openapi.json");
if (!res.ok) throw new Error(`openapi.json: HTTP ${res.status}`);
const doc = await res.json();

const sortKeys = (value) => {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]),
    );
  }
  return value;
};

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "openapi.json");
writeFileSync(out, `${JSON.stringify(sortKeys(doc), null, 2)}\n`);
console.log(`wrote ${out} (${Object.keys(doc.paths).length} paths)`);
