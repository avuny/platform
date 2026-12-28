import type {
  MessageLogger,
  MessageSender,
  SendInvitationInput,
  SendOtpMessageInput,
} from "./port.js"
import { silentMessageLogger } from "./port.js"
import { assertProviderOk, providerFetch } from "./provider-fetch.js"

export interface WhatsAppConfig {
  accessToken: string
  phoneNumberId: string
  otpTemplateName: string
  apiVersion: string
  defaultLang: string
  /** Provider fetch timeout; defaults to DEFAULT_PROVIDER_TIMEOUT_MS. */
  timeoutMs?: number
}

/**
 * WhatsApp Cloud API (Graph) adapter, ported from books
 * `WhatsAppMessageSender` — already SDK-free there. `fetch` is
 * injectable for tests; the product supplies credentials.
 * No `sendSecurityNotice`: books never implemented it for phone,
 * and the channel router skips it.
 */
export class WhatsAppMessageSender implements MessageSender {
  constructor(
    private readonly config: WhatsAppConfig,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly logger: MessageLogger = silentMessageLogger
  ) {}

  async sendOtp({ to, code, lang }: SendOtpMessageInput): Promise<void> {
    const {
      accessToken,
      phoneNumberId,
      otpTemplateName,
      apiVersion,
      defaultLang,
    } = this.config

    const res = await providerFetch(
      this.fetchFn,
      "WhatsApp",
      `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          // WhatsApp expects international format with digits only (no "+")
          to: to.replace(/\D/g, ""),
          type: "template",
          template: {
            name: otpTemplateName,
            language: { code: lang ?? defaultLang },
            components: [
              // Body: {{1}} = code
              { type: "body", parameters: [{ type: "text", text: code }] },
              // "Copy code" button of an Authentication template
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [{ type: "text", text: code }],
              },
            ],
          },
        }),
      },
      this.config.timeoutMs
    )
    assertProviderOk(res, "WhatsApp request failed")
  }

  async sendInvitation({ to, orgName, link }: SendInvitationInput): Promise<void> {
    const { accessToken, phoneNumberId, apiVersion } = this.config
    if (!accessToken || !phoneNumberId) {
      this.logger.warn(
        { to, orgName },
        "[WhatsApp DEV/FALLBACK] WhatsApp credentials not configured; invitation not sent."
      )
      return
    }
    const res = await providerFetch(
      this.fetchFn,
      "WhatsApp",
      `https://graph.facebook.com/${apiVersion || "v23.0"}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: to.replace(/\D/g, ""),
          type: "text",
          text: {
            body: `You have been invited to join ${orgName}. Click here to accept your invitation: ${link}`,
          },
        }),
      },
      this.config.timeoutMs
    )
    assertProviderOk(res, "WhatsApp request failed")
  }
}
