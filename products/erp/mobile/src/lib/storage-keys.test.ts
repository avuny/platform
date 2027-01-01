import { describe, expect, it } from "vitest";
import {
  accessTokenKey,
  languageStorageKey,
  refreshTokenKey,
  themeStorageKey,
} from "./storage-keys";

// expo-secure-store rejects any key containing a character outside
// [A-Za-z0-9._-]: setItemAsync throws and the write is lost. Every key the
// app persists through SecureStore has to satisfy that, or the thing it
// stores silently does not survive a restart.
const SECURE_STORE_KEY = /^[A-Za-z0-9._-]+$/;

describe("SecureStore keys", () => {
  it.each([
    ["language", languageStorageKey],
    ["theme", themeStorageKey],
    ["access token", accessTokenKey],
    ["refresh token", refreshTokenKey],
  ])("%s key is valid for expo-secure-store", (_label, key) => {
    expect(key).toMatch(SECURE_STORE_KEY);
  });

  it("pins the literal key values, not only their shape", () => {
    // The character rule alone does not catch a rename: erp-mobile.language
    // and erp-mobile.locale both pass it, and a rename silently drops every
    // stored locale, theme and session on upgrade. These strings are the
    // stored contract, so they are pinned exactly.
    expect(languageStorageKey).toBe("erp-mobile.language");
    expect(themeStorageKey).toBe("erp-mobile.theme");
    expect(accessTokenKey).toBe("erp-mobile.access-token");
    expect(refreshTokenKey).toBe("erp-mobile.refresh-token");
  });

  it("rejects the colon the keys used to carry", () => {
    expect("erp-mobile:language").not.toMatch(SECURE_STORE_KEY);
  });
});
