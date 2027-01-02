# Skill: write or refactor a Hono OpenAPI route

**Sole home for the route checklist.** A rule says must/must-not
(`.agents/rules/30-boundaries.md` "API routes"); this file says how,
step by step, and carries the checklist every `*.route.ts` is reviewed
against. Three files carry one pointer line each and no copied
checklist: `.agents/rules/30-boundaries.md`, root `AGENTS.md`, and
`packages/auth/AGENTS.md`.

Target shape, one copyable example and the reasoning behind each line:
the route migration plan, which is a working document outside this
repository. Every decision from it that changes what a route file looks
like is restated here in its own words, so this skill can be used without
it. This skill is the rule those PRs are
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
| Envelope switch (`successEnvelope`, `domainErrorEnvelope`) | `@avuny/hono` `src/response/envelope.ts` (PR-1) | the open envelope decision is switched here, never in a route file: today the success body is the bare route body, and whether it grows an envelope is the owner's call |
| `getRequestId`, `createNotFound`, `createOnError`, `BEARER_AUTH` | `@avuny/hono` `src/handlers/app-handlers.ts` (PR-1) | app-level handlers and request identity are package concerns |
| `globalErrorResponses`, `ServerErrorSchema` | `@avuny/utils` | books keeps them there; routes import them |
| Middleware (`originGuard`, `requireAuth`, `optionalAuth`) | `packages/auth/src/hono-routes/middleware.ts` (`createOriginGuard`, `createRequireAuth`, `createOptionalAuth`, built in `createAuthRouteDeps`/`createAccountRouteDeps`, #424) | a route declares middleware from `deps`; it never constructs one, and the handler reads identity from `c.get("user")` only |
| Schemas | `../contracts.js` (or `@avuny/contracts/<module>`) | a wire change must be a contract diff, not an inline edit |


## The target shape

One complete example, copied from the route migration plan (section 1,
written from books `main` a5915c8 against platform `dev`). It is here so
this skill can be used without the plan: the plan is a working document
outside the repository, and a checklist that sends a reader to a file
they cannot open is not a rule they can follow.

It is the change-password route because that route carries every hard
case - a body, a bearer requirement, an Origin check, a throttle status
and a 422 that can carry two bodies. It is shown in **today's wire
shape** (bare success body, `{error,messageKey,msg}` errors) because the
envelope shape is an open owner decision - the success body is the bare
route body today - and live routes keep working while it is open. The one line that changes if the envelope ruling goes to
books' shape is marked `ENVELOPE-SWITCH`. The body schema stays inline in
contracts from PR-5 onward - see the 200 line, which imports its response
schema rather than inlining one, because the guard rejects an inline
`z.object` in a route file. Nothing else in the
example changes.

```ts
// P/packages/auth/src/hono-routes/change-password.route.ts
import { createRoute } from "@hono/zod-openapi";
import {
  BEARER_AUTH,
  getRequestId,
  jsonError,
  jsonOk,
} from "@avuny/hono";
import { globalErrorResponses } from "@avuny/utils";
import {
  AuthErrorCode,
  apiValidationErrorSchema,
  changePasswordBodySchema,
  changePasswordResponseSchema,
} from "../contracts.js";
import type { AuthRouteDeps, AuthRouter } from "./route-deps.js";

export function registerChangePasswordRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, respondError, clientIp, originGuard, requireAuth } = deps;

  const route = createRoute({
    method: "patch",
    path: "/auth/password",
    operationId: "changePassword",
    tags: ["auth"],
    summary: "Change the caller's password and revoke the other sessions",
    security: [{ [BEARER_AUTH]: [] }],
    // Tuple order is #424's acceptance only; no 403/401 precedence
    // approval is claimed for it (khni #420 8309182237; D-AUTH-13 separate).
    middleware: [originGuard, requireAuth] as const,
    request: {
      body: { content: { "application/json": { schema: changePasswordBodySchema } } },
    },
    responses: {
      200: jsonOk("Changed; other sessions revoked", changePasswordResponseSchema),
      401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
      403: jsonError("Current password wrong, or origin not allowed", [
        AuthErrorCode.INVALID_CURRENT_PASSWORD,
        AuthErrorCode.INVALID_CREDENTIALS,
      ]),
      422: jsonError("Weak password", [AuthErrorCode.WEAK_PASSWORD], apiValidationErrorSchema),
      429: jsonError("Too many attempts", [AuthErrorCode.TOO_MANY_ATTEMPTS]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    const user = c.get("user"); // typed by AuthContextEnv on the router
    const body = c.req.valid("json");
    const result = await service.changePassword({
      caller: user,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: getRequestId(c),
    });
    if (!result.ok) return respondError(c, result);
    return c.json(result.data, 200); // ENVELOPE-SWITCH: c.json({ success: true, data: result.data }, 200)
  });
}
```

The lines that matter, against today's file:

- `createRoute` sits inside the register function, so the middleware
  instances come from `deps`.
- `security` and `middleware` are declared; both are visible in the
  OpenAPI document and to a reviewer.
- `honoPath` is deliberately absent from the imports. It exists for
  router-scoped `use`, and platform routes register on a shared app; a
  route file importing it is a sign someone is about to copy books'
  double registration.
- Request and response schemas come from `../contracts.js`, both of them:
  `changePasswordBodySchema` and `changePasswordResponseSchema` both
  live in contracts today (#424). A route that
  cannot import its response schema yet stays on the guard's allowlist -
  it does not inline a `z.object`, because the guard rejects that and the
  example would then be a shape nobody could copy.
- Every status lists its exact codes, so the generated client narrows
  per status.
- `...globalErrorResponses` last, so 500 is always declared.
- `requestId: getRequestId(c)` instead of `c.req.header("x-request-id")`.
- The 422 slot lists its domain code; the validation-hook body joins it
  as a union in PR-10.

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
    Named exception: sign-out declares [originGuard, optionalAuth] so the
    refresh-cookie fallback still works without a bearer (#424).
[ ] Origin-bearing writes declare originGuard in the pair above; no precedence approval is claimed for that order (khni #420 8309182237; D-AUTH-13 separate).
[ ] Never app.use()/router.use() for per-route middleware on a shared app.
[ ] Handler reads c.get("user"); it never parses the Authorization header for identity.

SCHEMAS
[ ] Request params, query and body schemas imported from ../contracts.js (or @avuny/contracts/<module>).
[ ] Response schemas imported from contracts. There is no inline exception: the
    guard rejects `z.object(` anywhere in a route file, so a route whose contract
    does not exist yet stays on the guard allowlist until the contract lands.
[ ] Path params that are ids are z.string().uuid(). Named exception:
    revoke-session keeps the plain-string sessionId param (D-AUTH-12).

RESPONSES
[ ] Success declared with jsonOk(description, schema).
[ ] Every error status declared with jsonError(description, [exact codes for that status]).
[ ] ...globalErrorResponses last.
[ ] Every status the handler or service can return is declared, including 429 when throttled
    and 500 through globalErrorResponses.
[ ] A 422 that can carry two bodies (validation hook + domain code) is declared as a union.
[ ] No c.json({ ... }) success literal and no hand-built error body in a route file:
    success returns the service data, errors go through respondError.
    Named exception: ERP GET /auth/me returns the context-derived
    { identityId, sessionId } literal, the shape it always answered (#424).

REQUEST IDENTITY
[ ] requestId: getRequestId(c) passed to the service, never c.req.header("x-request-id") directly.
[ ] Audit rows and log lines for one request carry the same id.

TESTS
[ ] One test per declared status, asserting status and body code.
[ ] A test for the unauthenticated case, and one for the foreign-Origin case
    (authenticated, so no 403/401 precedence is pinned; D-AUTH-13 separate).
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
  equivalent; adopting `handleResult` needs one Result vocabulary first,
  which is an open decision and not something a route PR can settle.
  Never invent an adapter per route.
  **Where `respondError` lives:** it is built by `createAuthRouteDeps` in
  `packages/auth/src/hono-routes/route-deps.ts` (`route-deps.ts:150-158`,
  and the OTP variant in `otp-route-deps.ts`) and reaches a route only
  through `AuthRouteDeps` - a route calls `deps.respondError`, it never
  imports or constructs one. `@avuny/hono` owns `handleResult`, the
  generic equivalent, and owns it for `@avuny/utils`' `Result`. The
  boundary is therefore: auth routes answer through `deps.respondError`
  today, `handleResult` becomes reachable from a route only when the two
  two result vocabularies are unified by that decision, and no route file
  holds an adapter in between. That is also why `.agents/rules/30-boundaries.md` can say
  `@avuny/hono` owns `handleResult` without contradicting this skill.
- **`defineErrorMap` / `domainErrorResponses`.** Dead code in books:
  exported nowhere and used in a test. `jsonError` per status covers it.
- **`console.log` in a route.** Books has one in a live sign-in route.
  `logHttpRequest` is the only logging path here.

## What a PR body must show

- The route files touched, and for each one: every status it can return
  and the code each carries, before and after.
- One line per checklist section, or a named reason the section is not
  satisfied in this PR.
- The command output for the tests, `pnpm codegen`, and the route guard
  (from PR-1; a route PR shrinks the allowlist by exactly the files it
  refactors). The guard enforces only the part of this list that can be
  read off a file: no inline `z.object`, every declared status built with
  `jsonOk`/`jsonError`, `...globalErrorResponses` last, no raw
  `x-request-id` read, no `app.use`/`router.use` for per-route middleware,
  and a request id taken from `getRequestId(c)`. A green guard says
  nothing about the rest of this list - operation ids, tags and summaries,
  middleware order, `c.get("user")`, status/code parity with the service,
  the per-status tests, the document snapshot, codegen and the
  housekeeping lines. Those are reviewer evidence and the PR body must
  show them independently of the guard.
- Any open owner decision the PR deliberately does not touch, named with
  the reason it cannot be and what stays true until it is ruled (for
  example: the success body stays the bare route body while the envelope
  shape is open).

## Stop and go back to the owner if

- the PR would change a status code, an error code, a field or a path
  that is not already covered by a parked decision;
- the snapshot diff removes or renames a path;
- a route cannot keep its current behaviour without a decision;
- the Codex/GPT gate raises a finding that conflicts with a decision
  record and the conflict cannot be settled from the record itself.
