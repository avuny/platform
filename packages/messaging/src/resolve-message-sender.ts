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
  logger?: MessageLogger
  /** Product-wired live adapters; required in live mode. */
  live?: { email: MessageSender; phone: MessageSender }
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
    return new CaptureMessageSender(options.outboxFile)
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
