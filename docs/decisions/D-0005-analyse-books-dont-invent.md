# D-0005 Analyse books, don't invent; password hashing is books PBKDF2

Status: accepted (Khaled, 2026-12-22 07:51 EET: "U should analyse
books and don't invent things because books was evolving and u need
to learn from it"). Applies to all agents.

## Rule

Before designing or building anything in platform that has a books
equivalent, analyse the books implementation and its evolution —
code, issues, decisions, incidents, comments explaining why. Reuse
the proven choice. Invent only with a named justification recorded
as a divergence and approved (plan section, Khaled ruling, or
decision record). "The plan said so" is not enough when the plan
itself never checked books. Rule home:
`.agents/rules/30-boundaries.md` (books-first section). Lesson entry
for `docs/memory/lessons.md` lands with PR #27, which creates that
tree — not duplicated here to avoid clobbering it (same as D-0004).

## What triggered it

S1 auth (PR #26) shipped scrypt (plan Q1) without checking books.
Books had already evolved password hashing through #1641: bcryptjs
(pure JS, ~75 ms CPU per compare) blew the Workers per-request CPU
budget and caused intermittent sign-in 503/1102s; books moved to
WebCrypto PBKDF2-HMAC-SHA256 at 100,000 iterations (the Workers cap),
stored format `pbkdf2-sha256$<iterations>$<salt>$<key>`, legacy
bcrypt verify + best-effort rehash on sign-in, constant dummy hash.
Plan Q1 scrypt is superseded by this decision; the plan in PR #8
is amended to match.

## Audit outcome (PR #26, 2026-12-22)

Fixed to match books: PBKDF2 hashing + dummy + legacy bcrypt
verify/rehash; refresh-token hash hex SHA-256 (was invented HMAC
with a hardcoded key); access token via jsonwebtoken HS256 (was
hand-rolled JWT); error codes REFRESH_TOKEN_INVALID /
REFRESH_TOKEN_REUSED / SESSION_NOT_FOUND 404 / UNAUTHENTICATED
(were invented SESSION_REVOKED / SESSION_EXPIRED /
REFRESH_REUSE_DETECTED); identifier classify/normalize (books D1);
identifier HMAC over the normalized identifier only; no audit row
for throttled attempts; platform from `x-client-platform` header,
web/mobile only (was body field incl. invented "api"); client IP
books #1685 (`cf-connecting-ip`, literal check, `0.0.0.0` bucket,
forwarded-for only outside production); cookie maxAge/Secure/
SameSite/domain books config shape; web refresh
`X-Requested-With` check (books D5); last-active touch on refresh;
intl catalogue wording verbatim from books.

Named divergences that stay (plan/Khaled approved): throttle
reserve-before-verify with fixed windows (plan 4.2; books counts
failure audit rows), per-refresh-token rows with grace (Q3; books
previous-hash reuse), idle+absolute session expiry (Q2),
suspension revokes + refresh refuses (D-AUTH-08), WEAK_PASSWORD
422 before proof (D-AUTH-05), kid header (plan 4.6), cookie path
`/auth` matching this api's mount (books `/api/auth`).

## Amendment: Hono OpenAPI (Khaled, 2026-12-22 07:57 EET)

"We will use hono open api like server in books." S1's plain-hono
routes were another unnamed divergence. Fixed in PR #26: auth
routes are `createRoute` definitions on `OpenAPIHono`
(@hono/zod-openapi, books version), books validation-hook shape,
erp/api serves `/openapi.json` + `/docs` swagger UI. Named
dependency: `@avuny/hono` migration (issue #18, agent-020) brings
`createOpenAPIRouter`/`handleResult` and books' build-time
generated document served as constant bytes (#1641); the local
router/hook and once-at-startup document build are swapped then.
Rule home: `.agents/rules/30-boundaries.md` (API routes section).
