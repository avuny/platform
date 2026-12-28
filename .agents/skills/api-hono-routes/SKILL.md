# Skill: write or refactor a Hono OpenAPI route

**Sole home for the route checklist.** A rule says must/must-not
(`.agents/rules/30-boundaries.md` "API routes"); this file says how,
step by step, and carries the checklist every `*.route.ts` is reviewed
against. Three files carry one pointer line each and no copied
checklist: `.agents/rules/30-boundaries.md`, root `AGENTS.md`, and
`packages/auth/AGENTS.md`.

Target shape, one copyable example and the reasoning behind each line:
the migration plan, section 1. This skill is the rule those PRs are
reviewed against; the plan is the order they land in.

## When this applies

Any PR that adds or edits a `*.route.ts`, a route's `route-deps.ts`,
or a response declaration in `@avuny/hono`. A route PR whose
description does not name this checklist is sent back by review.

## Where the pieces live

| Piece | Home | Why |
| --- | --- | --- |
| `createRoute` + handler | one `*.route.ts` per endpoint | one endpoint per file is what makes a route diff readable |
| Response declarations (`jsonOk`, `jsonError`) | `@avuny/hono` `src/response/route-responses.ts` (PR-1) | one surface, so the envelope decision stays a two-function change |
| Envelope switch (`successEnvelope`, `domainErrorEnvelope`) | `@avuny/hono` `src/response/envelope.ts` (PR-1) | the parked envelope decision (P-1) is switched here, never in a route file |
| `getRequestId`, `createNotFound`, `createOnError`, `BEARER_AUTH` | `@avuny/hono` `src/handlers/app-handlers.ts` (PR-1) | app-level handlers and request identity are package concerns |
| `globalErrorResponses`, `ServerErrorSchema` | `@avuny/utils` | books keeps them there; routes import them |
| Middleware (`originGuard`, `requireAuth`) | **not built yet.** Today the Origin check is copied into each route file and the token check is `requireAuthFromHeader` in `packages/auth/src/hono-routes/route-deps.ts`. PR-4 adds `packages/auth/src/hono-routes/middleware.ts` with `createOriginGuard` and `createRequireAuth`, both built in `createAuthRouteDeps` | a route declares middleware from `deps`; it never constructs one |
| Schemas | `../contracts.js` (or `@avuny/contracts/<module>`) | a wire change must be a contract diff, not an inline edit |

Rows marked **PR-1** and **PR-4** name files that do not exist on `dev`
yet: they are the route-migration PRs that create them (plan section
2.3). Checked against `dev` when this list was written - the auth route
directory holds no `middleware.ts`, so a reader looking for one there is
looking at a file the plan has not landed. Everything else in the table
is at its path today.

## The procedure

1. **Read the route you are about to change, and its tests.** Note the
   statuses it can return today, the codes each carries, and whether it
   sets or deletes a cookie. The refactor keeps every status, code,
   field and path unless a parked decision says otherwise.
2. **Check the route against the list below, item by item.** Every miss
   is either fixed in this PR or named in the PR body with the reason it
   cannot be.
3. **Write the status tests before changing the response object.**
   These routes are live behind a committed OpenAPI snapshot; a
   regenerated snapshot with a changed shape silently changes screens.
   One test per declared status, asserting status and body code.
4. **Change the declaration and the handler together.** `jsonOk` /
   `jsonError` per status, `...globalErrorResponses` last,
   `getRequestId(c)` for the request id, errors through `respondError`.
5. **Run `pnpm codegen` in the same head** and commit the snapshot and
   the generated client. CI fails on drift, and a stale snapshot with a
   changed shape is the failure that reaches users.
6. **Update the package's `PROGRESS.md`** (or the product's equivalent)
   when the slice it belongs to moves.
7. **Request the Codex/GPT review at the exact head** in the same cycle
   the PR opens (review skill, "Trigger early, in parallel"), and keep
   working while it is pending.

## Route checklist (platform)

```text
Route checklist (platform). Every *.route.ts must satisfy all of these.

SHAPE
[ ] One endpoint per file, named <verb>-<resource>.route.ts, kebab-case.
[ ] Exported as register<Name>Route(app: AuthRouter, deps: AuthRouteDeps) (or the product's equivalent).
[ ] createRoute inside the register function, so middleware instances come from deps.
[ ] operationId camelCase and unique; tags = module name; summary = one sentence, no trailing period.

MIDDLEWARE
[ ] Protected route: middleware: [originGuard, requireAuth] as const, in that order.
[ ] Origin-bearing writes: originGuard first. Order is behaviour, not style.
[ ] Never app.use()/router.use() for per-route middleware on a shared app.
[ ] Handler reads c.get("user"); it never parses the Authorization header for identity.

SCHEMAS
[ ] Request params, query and body schemas imported from ../contracts.js (or @avuny/contracts/<module>).
[ ] Response schemas imported from contracts; the only inline schema allowed is a trivial
    wrapper, and it gets a contract in the same PR.
[ ] No z.object(...) declared inside a route file except the above.
[ ] Path params that are ids are z.string().uuid().

RESPONSES
[ ] Success declared with jsonOk(description, schema).
[ ] Every error status declared with jsonError(description, [exact codes for that status]).
[ ] ...globalErrorResponses last.
[ ] Every status the handler or service can return is declared, including 429 when throttled
    and 500 through globalErrorResponses.
[ ] A 422 that can carry two bodies (validation hook + domain code) is declared as a union.
[ ] No c.json({ ... }) success literal and no hand-built error body in a route file:
    success returns the service data, errors go through respondError.

REQUEST IDENTITY
[ ] requestId: getRequestId(c) passed to the service, never c.req.header("x-request-id") directly.
[ ] Audit rows and log lines for one request carry the same id.

TESTS
[ ] One test per declared status, asserting status and body code.
[ ] A test for the unauthenticated case, and one for the foreign-Origin case.
[ ] OpenAPI: the route appears with the expected statuses (the product's document test covers it).

HOUSEKEEPING
[ ] pnpm codegen run; the committed snapshot and generated client are in the same head.
[ ] packages/auth/PROGRESS.md (or the product's equivalent) updated.
[ ] No console.log, no TODO without an issue number.
```

## What must not be copied from books

Books is the reference for the shape, not for every line. These are the
places where copying books into platform is wrong, and why:

- **`router.use` for per-route middleware.** Books declares auth twice,
  in `middleware:` and on a per-route router. That is safe there only
  because each route gets its own router; platform registers many routes
  on one shared app, where `app.use("/auth/sessions", ...)` also covers
  `/auth/sessions/{sessionId}`. `middleware:` alone is the platform form.
- **`handleResult` per route.** Platform's auth result vocabulary
  (`{ok,error,messageKey}`) is not `@avuny/utils`' `Result`
  (`{success,error,msg}`). `respondError` is the package's single
  equivalent; adopting `handleResult` needs one Result vocabulary first
  (parked, P-7). Never invent an adapter per route.
- **`defineErrorMap` / `domainErrorResponses`.** Dead code in books:
  exported nowhere and used in a test. `jsonError` per status covers it.
- **`console.log` in a route.** Books has one in a live sign-in route.
  `logHttpRequest` is the only logging path here.

## What a PR body must show

- The route files touched, and for each one: every status it can return
  and the code each carries, before and after.
- One line per checklist section, or a named reason the section is not
  satisfied in this PR.
- The command output for the tests, `pnpm codegen`, and the guard that
  enforces this list (it exists from PR-1; a route PR shrinks the
  allowlist by exactly the files it refactors).
- Any parked decision (P-1..P-7) the PR deliberately does not touch,
  named with the reason.

## Stop and go back to the owner if

- the PR would change a status code, an error code, a field or a path
  that is not already covered by a parked decision;
- the snapshot diff removes or renames a path;
- a route cannot keep its current behaviour without a decision;
- the Codex/GPT gate raises a finding that conflicts with a decision
  record and the conflict cannot be settled from the record itself.
