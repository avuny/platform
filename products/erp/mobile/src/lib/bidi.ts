// Bidi isolation for LTR data (email addresses) interpolated into
// RTL copy: the sign-up block description is a plain string, so
// the email is wrapped in Unicode LRI/PDI isolates (U+2066/U+2069)
// instead of a bidi element. Without this the trailing punctuation
// of the Arabic sentence jumps to the wrong side of the address.
// Mirrors erp/web src/lib/bidi.ts (same proven shape).
export const isolateLtr = (value: string): string =>
  `\u2066${value}\u2069`;
