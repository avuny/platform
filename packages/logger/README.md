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
iteration, so overridden iterators never run. Projection is
bounded: 1000 items per array/Map/Set/object/Error-custom-properties
plus a `[truncated]` marker, a shared node budget and a depth cap,
and object/Error enumeration itself is capped (at most 2000
candidate keys examined, non-enumerable/symbol/skipped counting
toward that budget, descriptor reads only within it, never a
full descriptor map), so a huge sparse
array or collection cannot expand unbounded. One named residual:
`Reflect.ownKeys` materialises the complete own-key array before
iteration — for a hostile Proxy and equally for an ordinary object
with N own keys — and no JS API enumerates own keys lazily, so the
candidate cap bounds descriptor reads and projection work, not the
initial O(N) key-list enumeration/allocation. Producers must bound
payload size before logging; accepting that residual for arbitrary
objects is an owner scope decision, not a hard bound claimed here. Errors are projected from
descriptors only — the original Error is never handed to pino's
standard serializer — so hostile/frozen Errors cannot throw inside
logging or mask the caller's error; the cause chain is folded into
message/stack, cycle-bounded. Log plain fields
rather than built-in instances (URL/RegExp project to `{}`;
typed arrays project their numeric indices). Every projected
string (log message, error message/stack, structured fields such
as `msg`) is scrubbed for recognisable secret shapes (sensitive
key=value pairs including JSON-quoted keys/values, "otp/code
123456", "token is <value>", Bearer credentials, JWTs, email
addresses) as a fail-closed backstop; producers must still
never put codes, tokens or recipients in message strings.
`%s`-style format arguments are interpolated by the logger
before scrubbing, so a secret split across the format string and
its arguments is scrubbed in assembled form; object format
arguments are projected through the same redaction; numeric
specifiers accept primitives only, never invoking conversion
hooks (`Symbol.toPrimitive`/`valueOf`/`toString`). Dates
project via Date intrinsics to their ISO string, so customised
Date methods/accessors never run.

Who may import: backend services and server entrypoints. This
package imports no product code.
