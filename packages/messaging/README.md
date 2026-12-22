# @avuny/messaging

Messaging port ported from books `modules/messaging`: `MessageSender`
(otp / security-notice / invitation), capture sink
(`MESSAGE_SENDER_MODE=capture`, refused in production), console
sender (dev only), channel router, WhatsApp and Resend fetch
adapters. Core holds no provider SDK and reads no env — the product
composition root passes env values to `resolveMessageSender` and
wires live adapters. Send failures throw; a missing optional method
is skipped by the router. First consumer: auth S2 OTP delivery.

Who may import: any product surface or universal package. This
package imports nothing.
