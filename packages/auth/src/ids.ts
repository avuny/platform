import { randomBytes } from "node:crypto";

// L2: primary keys are app-generated UUIDv7, so the id is time-ordered and no
// database default is needed (schema.ts has no defaultRandom()). Lives here,
// outside the Drizzle adapter, because anything that answers with an id the
// caller can compare - including a decoy that must be indistinguishable from a
// real row - has to mint the same version and format.
export function uuidv7(): string {
  const bytes = randomBytes(16);
  const ts = BigInt(Date.now());
  for (let i = 0; i < 6; i += 1) {
    bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
