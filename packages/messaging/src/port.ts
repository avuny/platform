/**
 * Messaging port, ported from books
 * `apps/server/src/api/modules/messaging/shell/messaging.service.ts`.
 *
 * Core holds no provider SDK and reads no env: a product composition
 * root wires adapters (email / phone) and resolves the mode. Send
 * failures throw; an adapter that does not implement an optional
 * method is skipped by the channel router, never an error.
 */

export interface SendOtpMessageInput {
  to: string
  type: "email" | "phone"
  code: string
  purpose: string
  lang?: string
}

export interface SendSecurityNoticeInput {
  to: string
  type: "email" | "phone"
  event: string
  lang?: string
}

export interface SendInvitationInput {
  to: string
  type: "email" | "phone"
  orgName: string
  link: string
  expiresAt: Date
}

export interface MessageSender {
  sendOtp(input: SendOtpMessageInput): Promise<void>
  sendSecurityNotice?(input: SendSecurityNoticeInput): Promise<void>
  sendInvitation?(input: SendInvitationInput): Promise<void>
}

export type MessageChannel = SendOtpMessageInput["type"]

/** Minimal logger shape adapters may use; products inject their own. */
export interface MessageLogger {
  info(fields: Record<string, unknown>, message: string): void
  warn(fields: Record<string, unknown>, message: string): void
  debug(fields: Record<string, unknown>, message: string): void
}

export const silentMessageLogger: MessageLogger = {
  info: () => {},
  warn: () => {},
  debug: () => {},
}
