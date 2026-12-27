import { describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { signAccessToken, verifyAccessTokenWithKeys } from "./crypto/tokens.js";

// 6A: kid verification. Signing already wrote a kid header, but nothing
// read it: verification used one key and ignored the header entirely, so
// a key rotation could only be done by invalidating every live session.
// With a key map, the token's own kid picks the key and an unknown kid is
// refused instead of being tried against whatever key is configured.

const keyA = "key-a-0123456789";
const keyB = "key-b-0123456789";
const payload = { sub: "identity-1", sid: "session-1" };

const sign = (key: string, kid: string) =>
  signAccessToken(key, kid, payload, 900).accessToken;

describe("verify by kid (6A)", () => {
  it("verifies a token with the key its kid names, for both keys during a rotation", () => {
    const keys = { accessTokenKey: keyA, accessTokenKeys: { a1: keyA, a2: keyB } };
    expect(verifyAccessTokenWithKeys(keys, sign(keyA, "a1"))).toMatchObject(payload);
    // The second key is live at the same time: that is what makes a
    // rotation possible without logging everyone out.
    expect(verifyAccessTokenWithKeys(keys, sign(keyB, "a2"))).toMatchObject(payload);
  });

  it("refuses a token whose kid is unknown, even if some key would verify it", () => {
    const keys = { accessTokenKey: keyA, accessTokenKeys: { a1: keyA } };
    expect(verifyAccessTokenWithKeys(keys, sign(keyA, "a9"))).toBeNull();
  });

  it("refuses a token whose kid names a different key than the one that signed it", () => {
    const keys = { accessTokenKey: keyA, accessTokenKeys: { a1: keyA, a2: keyB } };
    expect(verifyAccessTokenWithKeys(keys, sign(keyA, "a2"))).toBeNull();
  });

  it("refuses a token with no kid at all when a map is configured", () => {
    const keys = { accessTokenKey: keyA, accessTokenKeys: { a1: keyA } };
    const noKid = jwt.sign(payload, keyA, { algorithm: "HS256", expiresIn: 900 });
    expect(verifyAccessTokenWithKeys(keys, noKid)).toBeNull();
  });

  it("keeps the single-key behaviour when no map is configured", () => {
    const keys = { accessTokenKey: keyA };
    expect(verifyAccessTokenWithKeys(keys, sign(keyA, "whatever"))).toMatchObject(payload);
    expect(verifyAccessTokenWithKeys(keys, sign(keyB, "whatever"))).toBeNull();
  });

  it("still refuses a proof token that carries the proof type claim", () => {
    const keys = { accessTokenKey: keyA, accessTokenKeys: { a1: keyA } };
    const proof = jwt.sign({ ...payload, typ: "proof" }, keyA, {
      algorithm: "HS256", expiresIn: 900, keyid: "a1",
    });
    expect(verifyAccessTokenWithKeys(keys, proof)).toBeNull();
  });
});
