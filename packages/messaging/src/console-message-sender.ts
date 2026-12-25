import type {
  MessageLogger,
  MessageSender,
  SendInvitationInput,
  SendOtpMessageInput,
  SendSecurityNoticeInput,
} from "./port.js"
import { silentMessageLogger } from "./port.js"

/**
 * Dev-only sender: logs the message instead of delivering it.
 * Ported from books `ConsoleMessageSender`; the logger is injected
 * instead of imported (core has no dependencies). Named divergence
 * (issue #162): the OTP code, recipient and invitation link never
 * enter the log message string — redaction cannot touch message
 * strings — they ride structured fields only, under keys the
 * logger redacts (`code`). Never wire this outside development/
 * test — `resolveMessageSender` and the product env schema refuse
 * console mode there (books allowed it if explicitly set; a
 * code-logging sender in production is a leak).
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
      "[DEV OTP SENDER] OTP code issued (see structured fields)"
    )
  }

  async sendSecurityNotice(input: SendSecurityNoticeInput): Promise<void> {
    this.logger.info(
      { to: input.to, type: input.type, event: input.event },
      "[DEV SECURITY NOTICE] Security notice issued (see structured fields)"
    )
  }

  async sendInvitation(input: SendInvitationInput): Promise<void> {
    this.logger.info(
      { to: input.to, type: input.type, orgName: input.orgName, link: input.link },
      "[DEV INVITATION] Invitation issued (see structured fields)"
    )
  }
}
