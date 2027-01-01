// Every key this app persists through expo-secure-store, in one place.
//
// expo-secure-store accepts only alphanumeric characters, ".", "-" and "_"
// in a key; anything else makes setItemAsync throw and the write is lost.
// These keys used to carry ":" - erp-mobile:language, erp-mobile:theme,
// erp-mobile:access-token, erp-mobile:refresh-token - and the app caught the
// rejection, so nothing persisted: no locale, no theme mode, and no session.
// A device sign-in could never have survived a restart. The native capture
// harness found it (run 52179127535: the Arabic cell switched language,
// relaunched, and came back in English).
//
// This module imports nothing, so the key rule can be tested without
// pulling React Native into the test runner.
export const languageStorageKey = "erp-mobile.language";
export const themeStorageKey = "erp-mobile.theme";
export const accessTokenKey = "erp-mobile.access-token";
export const refreshTokenKey = "erp-mobile.refresh-token";
