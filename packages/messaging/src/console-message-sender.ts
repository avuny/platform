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
 * strings — and they do not ride structured fields either (owner
 * review on PR #175: the rendered payload is what Pino emits, so a
 * structured `to`/`code`/`link` still leaks). Only a masked
 * destination and the purpose/event are logged; a developer who
 * needs the code uses capture mode. Never wire this outside development/
 * test — `resolveMessageSender` and the product env schema refuse
 * console mode there (books allowed it if explicitly set; a
 * code-logging sender in production is a leak).
 */
const maskDestination = (to: string): string => {
  const at = to.indexOf("@")
  if (at > 0) return `${to[0]}***${to.slice(at)}`
  return to.length > 2 ? `***${to.slice(-2)}` : "***"
}

export class ConsoleMessageSender implements MessageSender {
  constructor(private readonly logger: MessageLogger = silentMessageLogger) {}

  async sendOtp(input: SendOtpMessageInput): Promise<void> {
    this.logger.info(
      {
        destinationMasked: maskDestination(input.to),
        type: input.type,
        purpose: input.purpose,
      },
      "[DEV OTP SENDER] OTP code issued (capture mode reveals it)"
    )
  }

  async sendSecurityNotice(input: SendSecurityNoticeInput): Promise<void> {
    this.logger.info(
      {
        destinationMasked: maskDestination(input.to),
        type: input.type,
        event: input.event,
      },
      "[DEV SECURITY NOTICE] Security notice issued"
    )
  }

  async sendInvitation(input: SendInvitationInput): Promise<void> {
    this.logger.info(
      {
        destinationMasked: maskDestination(input.to),
        type: input.type,
        orgName: input.orgName,
      },
      "[DEV INVITATION] Invitation issued (link withheld)"
    )
  }
}
