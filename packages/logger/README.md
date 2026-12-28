# @avuny/logger

Shared structured logger (pino) migrated from books
`packages/logger`: env-based level, service/env base fields, ISO
timestamps, error serializers, credential redaction, pino-pretty
transport in development.

Serializers: registered for both `err` and `error` keys (the app
logs under `error`; pino convention is `err`), emitting
type/message/stack server-side only.

Redaction (parent #136 decision 7): by key name at any depth —
`password`, `code`, `otp`, `token`, `accessToken`, `refreshToken`,
`authorization`, `cookie`, `secret`, `identifier`, `email`,
`phone`, `link`, `tokenEncrypted`, `hash`, `identifierHmac` (plus
`to`, the message recipient, from the books original). Enforced by
a deep-redact formatter/serializer, with pino redact paths as
defence in depth. Payloads are projected to plain redacted data:
class instances, Maps and Sets are traversed like plain objects
(own enumerable data properties only; getters and `toJSON` are
never invoked), so a non-plain instance cannot bypass redaction.
Circular graphs (including self/mutual Error cycles) project to
`[circular]`; non-string Map keys are dropped, never coerced.
Arrays project index-by-index from descriptors (accessor elements
become `[accessor]`, never invoked) and Maps/Sets via intrinsic
iteration, so overridden iterators never run. Log plain fields
rather than built-in instances (URL/RegExp project to `{}`;
typed arrays project their numeric indices). Log messages and serialised error message/stack
are scrubbed for recognisable secret shapes (sensitive
key=value pairs, "otp/code 123456", Bearer credentials, JWTs,
email addresses) as a fail-closed backstop; producers must still
never put codes, tokens or recipients in message strings.

Who may import: backend services and server entrypoints. This
package imports no product code.
