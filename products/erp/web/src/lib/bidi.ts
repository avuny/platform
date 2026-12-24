// Bidi isolation for LTR data (email addresses) interpolated into
// RTL copy: FormShell description is a plain string, so the email
// is wrapped in Unicode LRI/PDI isolates (U+2066/U+2069) instead
// of a <bdi> element. Without this the trailing punctuation of
// the Arabic sentence jumps to the wrong side of the address.
export const isolateLtr = (value: string): string =>
  `\u2066${value}\u2069`;
