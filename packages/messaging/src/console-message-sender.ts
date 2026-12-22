import type {
  MessageLogger,
  MessageSender,
  SendInvitationInput,
  SendOtpMessageInput,
  SendSecurityNoticeInput,
} from "./port.js"
import { silentMessageLogger } from "./port.js"

/**
 * Dev-only sender: logs the message (including the OTP code) instead
 * of delivering it. Ported from books `ConsoleMessageSender`; the
 * logger is injected instead of imported (core has no dependencies).
 * Never wire this in production — `resolveMessageSender` refuses
 * console mode there too (named divergence: books allowed it if
 * explicitly set; a code-logging sender in production is a leak).
 */
export class ConsoleMessageSender implements MessageSender {
  constructor(private readonly logger: MessageLogger = silentMessageLogger) {}

  async sendOtp(input: SendOtpMessageInput): Promise<void> {
    this.logger.info(
      {
        to: input.to,
        type: input.type,
        code: input.code,
        purpose: input.purpose,
      },
      `[DEV OTP SENDER] Code for ${input.to} (${input.purpose}): ${input.code}`
    )
  }

  async sendSecurityNotice(input: SendSecurityNoticeInput): Promise<void> {
    this.logger.info(
      { to: input.to, type: input.type, event: input.event },
      `[DEV SECURITY NOTICE] Security notice for ${input.to}: ${input.event}`
    )
  }

  async sendInvitation(input: SendInvitationInput): Promise<void> {
    this.logger.info(
      { to: input.to, type: input.type, orgName: input.orgName, link: input.link },
      `[DEV INVITATION] Invitation for ${input.to} to join "${input.orgName}": ${input.link}`
    )
  }
}
