import type {
  MessageSender,
  SendInvitationInput,
  SendOtpMessageInput,
  SendSecurityNoticeInput,
} from "./port.js"
import { otpPurposeLabel } from "./otp-purpose-label.js"
import { assertProviderOk, providerFetch } from "./provider-fetch.js"

export interface ResendConfig {
  apiKey: string
  from: string
  /** Provider fetch timeout; defaults to DEFAULT_PROVIDER_TIMEOUT_MS. */
  timeoutMs?: number
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/**
 * Resend email adapter. Named divergence from books: books used the
 * `resend` SDK; core carries no provider SDK (issue #52), so this
 * calls the same provider HTTP API with injected `fetch`. Templates
 * are the books defaults; products localise by wiring their own
 * adapter or renderer later (contracts keys, not core strings).
 * Provider failure throws, as in books.
 */
export class ResendEmailSender implements MessageSender {
  constructor(
    private readonly config: ResendConfig,
    private readonly fetchFn: typeof fetch = fetch
  ) {}

  async sendOtp({ to, code, purpose }: SendOtpMessageInput): Promise<void> {
    await this.send({
      to,
      subject: "Your verification code",
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:auto">
          <p>Use this code to complete your <b>${escapeHtml(otpPurposeLabel(purpose))}</b>:</p>
          <p style="font-size:32px;letter-spacing:6px;font-weight:700">${escapeHtml(code)}</p>
          <p style="color:#666">If you didn't request this, you can ignore this email.</p>
        </div>`,
    })
  }

  async sendSecurityNotice({
    to,
    event,
  }: SendSecurityNoticeInput): Promise<void> {
    await this.send({
      to,
      subject: "Security notice",
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:auto">
          <p>${escapeHtml(event)}</p>
          <p style="color:#666">If this wasn't you, please secure your account immediately.</p>
        </div>`,
    })
  }

  async sendInvitation({
    to,
    orgName,
    link,
    expiresAt,
  }: SendInvitationInput): Promise<void> {
    await this.send({
      to,
      subject: `Invitation to join ${orgName}`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #eaeaea;border-radius:8px">
          <h2 style="color:#111;margin-top:0">You've been invited!</h2>
          <p style="color:#444;font-size:16px;line-height:24px">
            You have been invited to join <b>${escapeHtml(orgName)}</b>.
          </p>
          <div style="margin:28px 0">
            <a href="${escapeHtml(link)}" style="background-color:#111827;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:600;display:inline-block">Accept Invitation</a>
          </div>
          <p style="color:#666;font-size:13px;line-height:20px">
            This invitation expires on ${expiresAt.toLocaleDateString()}.
          </p>
          <hr style="border:none;border-top:1px solid #eaeaea;margin:24px 0" />
          <p style="color:#888;font-size:12px;word-break:break-all">
            If the button doesn't work, copy and paste this link into your browser:<br/>
            <a href="${escapeHtml(link)}" style="color:#2563eb">${escapeHtml(link)}</a>
          </p>
        </div>`,
    })
  }

  private async send(msg: {
    to: string
    subject: string
    html: string
  }): Promise<void> {
    const res = await providerFetch(
      this.fetchFn,
      "Resend",
      "https://api.resend.com/emails",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.config.from,
          to: [msg.to],
          subject: msg.subject,
          html: msg.html,
        }),
      },
      this.config.timeoutMs
    )
    assertProviderOk(res, "Resend email failed")
  }
}
