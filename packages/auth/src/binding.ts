import { hmacHex } from "./crypto/tokens.js";
import { normalizeIdentifier } from "./rules.js";

/**
 * The one home for the identifier binding formula (review finding 1).
 *
 * The OTP service hashes the destination this way when it creates a
 * challenge, stores that value on the row, and mints it into the proof
 * as `identifier`. Every consumer that has to match a proof back to a
 * submitted identifier must compute exactly this, so the formula lives
 * here and nowhere else; a second copy is how the two drifted apart.
 */
export function identifierBinding(
  secret: string,
  purpose: string,
  value: string,
): string {
  return hmacHex(secret, `${purpose}:${normalizeIdentifier(value)}`);
}
