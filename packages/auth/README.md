# @avuny/auth

One auth package for every product (ERP first, Workout second).
Factories with a deps object; no classes, no DI container, no secret
held by the package. Exports: `.` service/errors/rules, `./contracts`
client-safe schemas and error codes, `./drizzle` schema (one home,
plan section 6) and store, `./hono` standalone routes, `./testing`
in-memory store and fakes for tests only.

S1 status: package, schema draft, sign-in, sessions, refresh,
sign-out, requireAuth. Schema gate: Khaled approves the schema before
any migration is written. OTP/sign-up is S2.
