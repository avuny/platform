import { randomBytes } from "node:crypto"

/**
 * App-generated UUIDv7 primary keys, the platform convention (auth
 * schema L2): time-ordered ids, no `defaultRandom()` UUIDv4 default
 * defeating the ordering. Slice 1 keeps its own copy rather than
 * importing @avuny/auth for one helper; if a third package needs it,
 * promote it then.
 */
export function uuidv7(now: Date = new Date()): string {
  const bytes = randomBytes(16)
  const ms = now.getTime()
  bytes[0] = (ms / 2 ** 40) & 0xff
  bytes[1] = (ms / 2 ** 32) & 0xff
  bytes[2] = (ms / 2 ** 24) & 0xff
  bytes[3] = (ms / 2 ** 16) & 0xff
  bytes[4] = (ms / 2 ** 8) & 0xff
  bytes[5] = ms & 0xff
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString("hex")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
