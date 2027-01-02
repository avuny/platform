import { CaptureMessageSender } from "./capture-message-sender.js"
import { ChannelMessageSender } from "./channel-message-sender.js"
import { ConsoleMessageSender } from "./console-message-sender.js"
import type { MessageLogger, MessageSender } from "./port.js"

export type MessageSenderMode = "console" | "live" | "capture"

export interface ResolveMessageSenderOptions {
  /** `MESSAGE_SENDER_MODE` value, read by the product composition root. */
  mode?: string
  /** `NODE_ENV` value, read by the product composition root. */
  nodeEnv?: string
  /** True when live provider credentials exist (books defaulting rule). */
  hasLiveCredentials?: boolean
  /** Capture outbox JSONL path (`MESSAGE_OUTBOX_FILE`), capture mode only. */
  outboxFile?: string
  /**
   * Explicit opt-in for the plaintext file sink (`MESSAGE_OUTBOX_OPT_IN=true`).
   * Without it the capture sender stays in memory only.
   */
  outboxOptIn?: boolean
  logger?: MessageLogger
  /** Product-wired live adapters; required in live mode. */
  live?: { email: MessageSender; phone: MessageSender }
}

/** Paths the plaintext OTP sink may write to: the OS temp directory only. */
const OUTBOX_TEMP_PREFIXES = [
  "/tmp/",
  "/private/tmp/",
  "/var/folders/",
  "/private/var/folders/",
]

/**
 * Collapse `.` and `..` before the boundary is checked. Without this a
 * path like `/tmp/../repo/tracked.jsonl` or `.e2e/../../api/.env` passes
 * a lexical test and then resolves somewhere the sink must never write.
 * Textual on purpose: this module is imported by the Worker bundle, so
 * it takes no `node:path` dependency.
 */
function normalizeOutboxPath(outboxFile: string): string {
  const unified = outboxFile.replace(/\\/g, "/")
  const absolute = unified.startsWith("/")
  const parts: string[] = []
  for (const segment of unified.split("/")) {
    if (!segment || segment === ".") continue
    if (segment === "..") {
      parts.pop()
      continue
    }
    parts.push(segment)
  }
  return `${absolute ? "/" : ""}${parts.join("/")}`
}

/**
 * The plaintext OTP file sink is a test convenience that writes the
 * whole message, code included. An override must not be able to point
 * it at a tracked or shared path. This check is a cheap pre-filter on the
 * shape of the path, not the boundary: the boundary is the product's one
 * fixed outbox path plus the writer, which refuses symbolic links in every
 * component and opens with O_NOFOLLOW. Owner ruling:
 * khni, platform #420 comment 8309182237 (2 Jan 2027).
 */
export function assertLocalOutboxPath(outboxFile: string): void {
  const normalized = normalizeOutboxPath(outboxFile)
  if (!normalized.startsWith("/") && !/^[A-Za-z]:\//.test(normalized)) {
    throw new Error(
      `MESSAGE_OUTBOX_FILE must be an absolute path; refusing "${outboxFile}"`
    )
  }
  const segments = normalized.split("/")
  const inE2e = segments.includes(".e2e")
  const inTemp =
    OUTBOX_TEMP_PREFIXES.some((prefix) => normalized.startsWith(prefix)) ||
    /^[A-Za-z]:\/[^/]*\/(Temp|tmp)\//.test(normalized)
  if (!inE2e && !inTemp) {
    throw new Error(
      `MESSAGE_OUTBOX_FILE must stay inside a gitignored ".e2e" directory or the OS temp directory; refusing "${outboxFile}". The file holds plaintext OTP codes, so it is never allowed on a tracked or shared path`
    )
  }
}

/**
 * Mode resolution ported from books `getMessageSender()`, minus the
 * env-reading singleton: the product passes env values in.
 * - Default: "live" in production, else "live" iff live credentials
 *   exist, else "console" (books rule).
 * - `capture` is test-only and refused in production.
 * - Named divergence: `console` is also refused in production
 *   (it logs OTP codes); books allowed it when explicitly set.
 * - Unknown mode throws instead of falling through to live.
 */
export function resolveMessageSender(
  options: ResolveMessageSenderOptions
): MessageSender {
  const mode =
    options.mode ??
    (options.nodeEnv === "production"
      ? "live"
      : options.hasLiveCredentials
        ? "live"
        : "console")

  if (mode === "capture") {
    // Test-only sink. Never allow it to swallow real messages.
    if (options.nodeEnv === "production") {
      throw new Error(
        "MESSAGE_SENDER_MODE=capture is test-only and refused in production"
      )
    }
    const outboxFile = options.outboxFile?.trim() ? options.outboxFile : undefined
    if (outboxFile) {
      // Owner ruling (khni, platform #420 comment 8309182237, 2 Jan 2027):
      // the plaintext OTP file sink is allowed only under an explicit
      // local/test opt-in, documented, never by default and never in
      // production. Absent the opt-in the sink stays in memory.
      if (!options.outboxOptIn) {
        throw new Error(
          'MESSAGE_OUTBOX_FILE holds plaintext OTP codes and is off unless MESSAGE_OUTBOX_OPT_IN=true is set explicitly (local/test only)'
        )
      }
      assertLocalOutboxPath(outboxFile)
    }
    return new CaptureMessageSender(outboxFile)
  }

  if (mode === "console") {
    if (options.nodeEnv === "production") {
      throw new Error(
        "MESSAGE_SENDER_MODE=console is dev-only and refused in production"
      )
    }
    return new ConsoleMessageSender(options.logger)
  }

  if (mode === "live") {
    if (!options.live) {
      throw new Error(
        "MESSAGE_SENDER_MODE=live needs product-wired email and phone adapters"
      )
    }
    return new ChannelMessageSender(options.live, options.logger)
  }

  throw new Error(`Unknown MESSAGE_SENDER_MODE: ${mode}`)
}

/**
 * Test helper: the capture sender, so a test can read the OTP /
 * invitation link the real flow produced. Throws unless the sender
 * is a capture sink (books `getCaptureOutbox`, without the singleton).
 */
export function asCaptureOutbox(sender: MessageSender): CaptureMessageSender {
  if (!(sender instanceof CaptureMessageSender)) {
    throw new Error("asCaptureOutbox() needs MESSAGE_SENDER_MODE=capture")
  }
  return sender
}
