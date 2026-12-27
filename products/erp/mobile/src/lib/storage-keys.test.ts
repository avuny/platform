import { describe, expect, it } from "vitest";
import { languageStorageKey } from "./language";
import { themeStorageKey } from "./theme";

// expo-secure-store rejects any key containing a character outside
// [A-Za-z0-9._-]: setItemAsync throws and the write is lost. Every key the
// app persists through SecureStore has to satisfy that, or the thing it
// stores silently does not survive a restart.
const SECURE_STORE_KEY = /^[A-Za-z0-9._-]+$/;

describe("SecureStore keys", () => {
  it.each([
    ["language", languageStorageKey],
    ["theme", themeStorageKey],
    ["access token", "erp-mobile.access-token"],
    ["refresh token", "erp-mobile.refresh-token"],
  ])("%s key is valid for expo-secure-store", (_label, key) => {
    expect(key).toMatch(SECURE_STORE_KEY);
  });

  it("rejects the colon the keys used to carry", () => {
    expect("erp-mobile:language").not.toMatch(SECURE_STORE_KEY);
  });
});
