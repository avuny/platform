/**
 * Capture sink: the in-memory shape of books' capture message sender
 * (`apps/server/src/api/modules/messaging/shell/capture-message-sender.ts`,
 * books `a5915c8f`). Capture, never send (#84 draft rule 5): a test
 * rig records what the app tried to deliver so a spec can read the
 * OTP the real flow produced; no real sender exists in any tier.
 *
 * Named divergences from books: a factory instead of a class
 * (platform clean-code rule, no classes/DI), and no outbox-file
 * append yet — that is the out-of-process Playwright leg, owned by
 * the product harness (#115 for erp/web) until a second consumer
 * proves the shared shape. Message kinds mirror books exactly.
 */

/** One message the app tried to deliver, exactly as a provider would have received it. */
export type CapturedMessage =
  | { kind: "otp"; at: string; to: string; code: string }
  | { kind: "security-notice"; at: string; to: string; subject?: string }
  | { kind: "invitation"; at: string; to: string; link: string }

export interface CaptureSink {
  record(message: CapturedMessage): void
  /** Every captured message, oldest first. */
  all(): readonly CapturedMessage[]
  clear(): void
  /** Latest OTP code sent to `identifier`; throws with what was captured instead. */
  lastOtp(identifier: string): string
  /** Latest invitation sent to `identifier`, with the token parsed out of its link. */
  lastInvitation(identifier: string): { link: string; token: string }
}

export function createCaptureSink(): CaptureSink {
  const messages: CapturedMessage[] = []

  const describe = () =>
    messages.map((m) => `${m.kind}→${m.to}`).join(", ") || "nothing"

  return {
    record(message) {
      messages.push(message)
    },
    all() {
      return messages
    },
    clear() {
      messages.length = 0
    },
    lastOtp(identifier) {
      const to = identifier.trim().toLowerCase()
      const otp = messages
        .filter((m) => m.kind === "otp" && m.to.toLowerCase() === to)
        .at(-1)
      if (!otp || otp.kind !== "otp") {
        throw new Error(
          `No OTP was delivered to "${identifier}". Captured so far: ${describe()}`,
        )
      }
      return otp.code
    },
    lastInvitation(identifier) {
      const to = identifier.trim().toLowerCase()
      const invitation = messages
        .filter((m) => m.kind === "invitation" && m.to.toLowerCase() === to)
        .at(-1)
      if (!invitation || invitation.kind !== "invitation") {
        throw new Error(
          `No invitation was delivered to "${identifier}". Captured so far: ${describe()}`,
        )
      }
      const token = new URL(invitation.link).searchParams.get("token")
      if (!token) {
        throw new Error(
          `Invitation link for "${identifier}" carries no token parameter: ${invitation.link}`,
        )
      }
      return { link: invitation.link, token }
    },
  }
}
