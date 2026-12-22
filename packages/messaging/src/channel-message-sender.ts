import type {
  MessageChannel,
  MessageLogger,
  MessageSender,
  SendInvitationInput,
  SendOtpMessageInput,
  SendSecurityNoticeInput,
} from "./port.js"
import { silentMessageLogger } from "./port.js"

/**
 * Routes by channel (`type`) to the product-wired adapter, as books
 * `ChannelMessageSender` did. An adapter missing an optional method
 * is logged and skipped, never thrown — books behaviour, preserved.
 */
export class ChannelMessageSender implements MessageSender {
  constructor(
    private readonly strategies: Record<MessageChannel, MessageSender>,
    private readonly logger: MessageLogger = silentMessageLogger
  ) {}

  async sendOtp(input: SendOtpMessageInput): Promise<void> {
    await this.strategies[input.type].sendOtp(input)
    this.logger.info({ type: input.type, purpose: input.purpose }, "OTP sent")
  }

  async sendSecurityNotice(input: SendSecurityNoticeInput): Promise<void> {
    const strategy = this.strategies[input.type]
    if (!strategy.sendSecurityNotice) {
      this.logger.debug(
        { type: input.type },
        "Security notice not supported for channel"
      )
      return
    }
    await strategy.sendSecurityNotice(input)
  }

  async sendInvitation(input: SendInvitationInput): Promise<void> {
    const strategy = this.strategies[input.type]
    if (!strategy?.sendInvitation) {
      this.logger.warn(
        { type: input.type },
        "Invitation sending not supported for channel"
      )
      return
    }
    await strategy.sendInvitation(input)
  }
}
