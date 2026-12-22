import { describe, expect, it } from "vitest";
import {
  PBKDF2_ITERATIONS,
  dummyHashFor,
  hashPassword,
  needsRehash,
  verifyDummyPassword,
  verifyPassword,
} from "./password.js";

// Books users.crypto behaviour (#1641, D-0005): PBKDF2 WebCrypto
// 100,000 rounds, books stored format, legacy bcrypt verify,
// constant dummy hash.
describe("password hashing (books #1641)", () => {
  it("hashes in books pbkdf2-sha256 format at 100,000 iterations", async () => {
    const hash = await hashPassword("correct-horse-9");
    expect(hash).toMatch(/^pbkdf2-sha256\$100000\$[^$]+\$[^$]+$/);
    expect(PBKDF2_ITERATIONS).toBe(100_000);
    expect(await verifyPassword("correct-horse-9", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
    expect(needsRehash(hash)).toBe(false);
  });

  it("verifies legacy bcrypt hashes and flags them for rehash", async () => {
    const legacy =
      "$2b$10$DmwWQW5dtaThinu18GQQx.OotQLz287Rm81AnTG4W0aIjC8uSC.oW";
    expect(await verifyPassword("correct-horse-9", legacy)).toBe(true);
    expect(await verifyPassword("wrong-password", legacy)).toBe(false);
    expect(needsRehash(legacy)).toBe(true);
  });

  it("dummy hash is a constant current-parameter PBKDF2 hash", async () => {
    expect(dummyHashFor()).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(dummyHashFor()).toBe(dummyHashFor());
    expect(await verifyDummyPassword("whatever-9")).toBe(false);
  });

  it("malformed or tampered stored hashes fail closed", async () => {
    for (const bad of [
      "",
      "scrypt$16384$8$5$c2FsdA==$aGFzaA==",
      "pbkdf2-sha256$999999999$AAECAwQFBgcICQoLDA0ODw==$NFnIw275zEeCqMVHF/vvImWibJUXR8QyVx5Kiz95k94=",
      "pbkdf2-sha256$100000$not-base64!$also-not!",
      "plaintext",
    ]) {
      expect(await verifyPassword("correct-horse-9", bad)).toBe(false);
    }
  });
});
