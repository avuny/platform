import type {
  MessageSender,
  SendInvitationInput,
  SendOtpMessageInput,
  SendSecurityNoticeInput,
} from "./port.js"

/** One message the app tried to deliver, exactly as a provider would have received it. */
export type CapturedMessage =
  | ({ kind: "otp"; at: string } & SendOtpMessageInput)
  | ({ kind: "security-notice"; at: string } & SendSecurityNoticeInput)
  | ({ kind: "invitation"; at: string } & Omit<
      SendInvitationInput,
      "expiresAt"
    > & {
        expiresAt: string
      })

/**
 * TEST-ONLY sender (MESSAGE_SENDER_MODE=capture). Nothing leaves the
 * process; the message is kept in memory so an in-process integration
 * test can read the OTP the real flow produced.
 *
 * Out-of-process suites set an outbox file: every message is also
 * appended there as one JSON object per line. That sink writes the
 * whole message, OTP code included, so it is off unless
 * `MESSAGE_OUTBOX_OPT_IN=true` is set explicitly, and its path must
 * stay inside a gitignored `.e2e` directory or the OS temp directory
 * (khni, platform #420 comment 8309182237).
 *
 * `resolveMessageSender()` refuses this mode in production.
 * Ported from books `capture-message-sender.ts`; the outbox path is
 * injected instead of read from env (core reads no env).
 */
export class CaptureMessageSender implements MessageSender {
  private readonly messages: CapturedMessage[] = []

  constructor(private readonly outboxFile?: string) {}

  async sendOtp(input: SendOtpMessageInput): Promise<void> {
    await this.record({ kind: "otp", at: new Date().toISOString(), ...input })
  }

  async sendSecurityNotice(input: SendSecurityNoticeInput): Promise<void> {
    await this.record({
      kind: "security-notice",
      at: new Date().toISOString(),
      ...input,
    })
  }

  async sendInvitation(input: SendInvitationInput): Promise<void> {
    await this.record({
      kind: "invitation",
      at: new Date().toISOString(),
      ...input,
      expiresAt: input.expiresAt.toISOString(),
    })
  }

  /** Every captured message, oldest first. */
  all(): readonly CapturedMessage[] {
    return this.messages
  }

  /** Latest OTP code sent to `identifier`; throws with a useful message if none was sent. */
  lastOtp(identifier: string): string {
    const to = identifier.trim().toLowerCase()
    const otp = this.messages
      .filter((m) => m.kind === "otp" && m.to.toLowerCase() === to)
      .at(-1)
    if (!otp || otp.kind !== "otp") {
      throw new Error(
        `No OTP was delivered to "${identifier}". Captured so far: ${
          this.messages.map((m) => `${m.kind}→${m.to}`).join(", ") || "nothing"
        }`
      )
    }
    return otp.code
  }

  /** Latest invitation sent to `identifier`, with the token parsed out of its link. */
  lastInvitation(identifier: string): { link: string; token: string } {
    const to = identifier.trim().toLowerCase()
    const invitation = this.messages
      .filter((m) => m.kind === "invitation" && m.to.toLowerCase() === to)
      .at(-1)
    if (!invitation || invitation.kind !== "invitation") {
      throw new Error(`No invitation was delivered to "${identifier}"`)
    }
    const token = new URL(invitation.link).searchParams.get("token")
    if (!token)
      throw new Error(`Invitation link has no token: ${invitation.link}`)
    return { link: invitation.link, token }
  }

  clear(): void {
    this.messages.length = 0
  }

  private async record(message: CapturedMessage): Promise<void> {
    this.messages.push(message)
    if (!this.outboxFile) return
    // Dynamic import keeps the Worker bundle free of node:fs unless the file
    // sink is used.
    const { mkdir, lstat, open } = await import("node:fs/promises")
    const { constants } = await import("node:fs")
    const { dirname, parse, resolve, sep } = await import("node:path")
    const target = resolve(this.outboxFile)
    await mkdir(dirname(target), { recursive: true })
    // A symlinked directory would carry the write outside the ignored tree
    // without any tracked change, so every component of the parent chain is
    // checked before anything is opened (gate F1 at 4c670f7).
    const root = parse(target).root
    let walked = root
    for (const part of dirname(target).slice(root.length).split(sep)) {
      if (!part) continue
      walked = walked === root ? `${root}${part}` : `${walked}${sep}${part}`
      const stat = await lstat(walked)
      if (stat.isSymbolicLink()) {
        throw new Error(
          `capture outbox path component "${walked}" is a symbolic link; refusing to write plaintext OTP codes through it`
        )
      }
    }
    // O_NOFOLLOW refuses a symlinked final component, so a link at the file
    // itself cannot redirect the append either.
    const handle = await open(
      target,
      constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | constants.O_NOFOLLOW,
      0o600
    )
    try {
      await handle.appendFile(`${JSON.stringify(message)}\n`)
    } finally {
      await handle.close()
    }
  }
}
