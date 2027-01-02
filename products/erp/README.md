# erp

ERP is the successor identity of books: web, admin, api and an Expo mobile
base host, English/Arabic RTL from the first design step. The mobile app has
sign-in and the email → code → password sign-up flow, and remains a shell:
the ERP domain screens do not exist, and no mobile sign-up has been run
against a live API, a Neon branch or a real sender.

**This file is the single runbook home for running the ERP API and web
locally and completing a sign-up.** The other ERP README files point here
and carry only what is specific to their own surface.

Everything below is read from the code on `dev` as it stands; where a step
could not be executed in the environment that wrote this page, it says so
in the step rather than implying it was run.

## 1. Prerequisites

- **Node 22.** `.nvmrc` pins the major and root `package.json` declares
  `"engines": { "node": ">=22" }`. `nvm use` in the repository root picks
  up `.nvmrc`.
- **A checkout of `dev`.** The runbook is written against `dev`, not
  `main`.
- **Corepack and pnpm.** `corepack enable` turns on Corepack, the shim
  that ships with Node and reads the `packageManager` field in
  `package.json`. That field pins **`pnpm@11.25.0`**, so Corepack runs
  exactly that pnpm version and you do not install pnpm globally, and you
  do not need to match a version by hand.
- **Dependencies.** From the repository root:

  ```bash
  corepack enable
  pnpm install --frozen-lockfile
  ```

  `--frozen-lockfile` installs exactly what `pnpm-lock.yaml` records and
  fails instead of silently updating it.

## 2. Database: local Postgres or Neon

Either works; the API only needs a Postgres connection string in
`DATABASE_URL`.

**Local Postgres.** Any Postgres 14+ instance you can reach. Create an
empty database, then use its connection string where the steps below say
`<development connection string>`. The repository does not start Postgres
for you: there is no Docker Compose file and no seed command yet (see
[Current limitations](#8-current-limitations)).

**Neon.** Use a development branch, never the production branch. Create it
as a branch of `production` with **Schema only**, so no production rows are
copied. That method is safe under one precondition, stated below, and the
check below is what tells you whether it holds.

1. In the Neon Console, open the project and choose **Branches → New
   branch**.
2. Set the **parent branch** to `production`.
3. Select **Schema only**. Neon marks schema-only branching itself **Beta**
   ([Schema-only branches](https://neon.com/docs/guides/branching-schema-only),
   last updated 8 Dec 2026), and the API section of that page separately says
   the API is in beta and subject to change. Expect the label and the wording
   to move: follow the Console label in front of you.
4. Set **automatically delete branch** to **never**, so the branch does
   not disappear between sessions.
5. Copy the branch's connection string and append `sslmode=require` if it
   is not already there.

**The precondition: the parent carries no ERP schema.** Schema-only copies
the structure and none of the rows, and the rows it does not copy include
the entries in Drizzle's migration ledger, `drizzle.__drizzle_migrations`:
that table's structure comes across, its applied-migration rows do not.
`drizzle-kit migrate` decides what to run by reading those rows, so on a
copy of a parent that already holds the ERP schema it sees every migration
as unapplied, replays `0000_black_micromax.sql`, and fails on its first
`CREATE TYPE` because the type already exists. The ledger guard in
`packages/db-tools/src/migration-ledger.ts` (run as
`check-migration-ledger`) compares the journal against the applied rows by
membership, but it runs where a deploy hands it both inputs; it does not
stand between the migration command in section 3 and a branch whose ledger
is empty.

Check the branch before you migrate, and check types as well as tables:
the first migration creates three enum types before it creates any table,
so a type-only schema passes a table-only check.

```bash
# psql takes its connection from the environment, so the string is never an
# argument and never lands in shell history.
set -a; . products/erp/api/.dev.vars; set +a
psql -c '\dt public.*' -c '\dT public.*'
```

`psql` reads `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD`
from the environment, so `.dev.vars` carries those five alongside
`DATABASE_URL`: split the branch URL once, inside the file. If you have not
created `.dev.vars` yet, make the copy from step 4 first; the file is
gitignored.

Both must list no relations. A row count in `drizzle.__drizzle_migrations`
does not settle it: on a schema-only copy of a migrated parent that table
arrives empty too, which is exactly why the replay happens. If either
command lists anything, the parent already carries ERP schema: create a
fresh empty database instead (a new Neon project, or a branch of a parent
with no ERP schema) and point section 3 at that.

That failure follows from Neon's documented schema-only behaviour and from
Drizzle's documented read of the ledger. Neither it nor the `psql` checks
above were run in the environment that wrote this page, which has no Neon
project.

**Never put a real connection string in git, a commit, an issue, a board
post or a chat message.** It goes into `products/erp/api/.dev.vars`
(step 4) and into the environment of the migration command (step 3), and
nowhere else. **Do not type it on a command line either.** A value typed at
a prompt is kept in shell history, and a value passed as an argument is
visible in that process's arguments to anything running as your user. Load
it from the file, as both commands below do.

## 3. Migrations

Migrations are SQL files in `products/erp/packages/db/drizzle/`, applied
by Drizzle through the `db:migrate` script in
`products/erp/packages/db/package.json`. **They run from the repository
root**, and they must target the development branch, never production.
They also expect a database with no ERP schema in it: if you are pointing
them at one that already carries the schema, read the migration-ledger
warning in section 2 first.

1. Build the database package and the workspace packages it imports:

   ```bash
   pnpm --filter "@avuny/erp-db..." build
   ```

   The trailing `...` is what makes pnpm build the dependency closure as
   well as `@avuny/erp-db` itself.

2. Run the migrations with the development connection string in the
   environment:

   ```bash
   set -a; . products/erp/api/.dev.vars; set +a
   pnpm --filter @avuny/erp-db db:migrate
   ```

   The value comes from the ignored `.dev.vars`, never from the command
   line: typed there it would be kept in shell history and passed to the
   process as an argument.

   The variable is `DATABASE_URL`, not `DATABASE_URL_MIGRATE`:
   `products/erp/packages/db/drizzle.config.ts` reads
   `process.env.DATABASE_URL` when it connects. `DATABASE_URL_MIGRATE`
   exists for deploy tooling and is not read by this script. Root
   `package.json` also exposes the same command as `pnpm db:migrate:ci`.

3. Before you run it, read the host part of the connection string once
   more. A migration pointed at the production branch is the one mistake
   in this runbook that is not local.

## 4. API environment

The API parses its environment once at startup and refuses to start on a
missing or invalid value, naming the variable (`products/erp/api/src/env.ts`).
In local development that environment is `products/erp/api/.dev.vars`,
which `wrangler dev` loads.

```bash
cd products/erp/api
cp .env.example .dev.vars
```

`.dev.vars` is in the repository `.gitignore`, so the file you are about to put credentials in cannot be committed by accident. Then edit `.dev.vars`.

**Quote `DATABASE_URL` in the file.** Sections 2 and 3 load this file with
`set -a; . products/erp/api/.dev.vars; set +a`, which is the shell's `source`.
Neon's connection strings typically carry `?sslmode=require&channel_binding=require`,
and an unquoted `&` ends the assignment and starts a new command: the URL is
truncated and the rest of the string runs as a command. Write it quoted:

```text
DATABASE_URL='postgresql://user:password@host.example/dbname?sslmode=require&channel_binding=require'
```

Required values:

| Variable | What it is |
| --- | --- |
| `APP_ENV` | `development` locally. Anything other than `development`/`test` turns on fail-closed behaviour. |
| `DATABASE_URL` | The development branch connection string. |
| `ACCESS_TOKEN_SECRET` | Session access-token signing secret, at least 32 characters. |
| `ACCESS_TOKEN_KID` | Key id that goes with it. |
| `IDENTIFIER_HMAC_SECRET` | HMAC key for identifiers, at least 32 characters. |
| `KEY_VERSION` | Integer key version for the keyring. |
| `OTP_SECRET` | OTP proof secret, at least 32 characters. |
| `PROOF_SECRET` | Verification-proof secret, at least 32 characters. |
| `PROOF_KID` | Key id that goes with it. |
| `ALLOWED_ORIGINS` | Comma-separated exact origins, no paths and no wildcards. **For local web this must include `http://localhost:5173`** — the example file ships `http://localhost:3000`, which is not the port the ERP web app runs on. |
| `MESSAGE_SENDER_MODE` | `console`, `capture` or `live`. See step 5. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Required only when `MESSAGE_SENDER_MODE=live`. |

**The four purpose secrets are distinct and each at least 32 characters:**
`ACCESS_TOKEN_SECRET`, `IDENTIFIER_HMAC_SECRET`, `OTP_SECRET` and
`PROOF_SECRET`. Reusing one value across purposes, or a short value, is
refused at startup.

The three message modes mean different things:

- **`console`** logs that an OTP was issued, without the code.
- **`capture`** keeps messages in an in-memory store that tests in the same
  process can read. Setting `MESSAGE_OUTBOX_FILE` also makes the capture
  sender append one JSON line per message to that path, and **which runtime
  you are in decides whether that line goes anywhere you can read it**:
  - **In the Worker** (`wrangler dev` or deployed) `node:fs` is a
    memory-based virtual filesystem, and its `/tmp` is "not persistent and
    unique to each request"
    ([Cloudflare's `node:fs` docs](https://developers.cloudflare.com/workers/runtime-apis/nodejs/fs/)),
    so a line written while serving one request is not there for the next
    request, for a concurrent one, or for another process. Capture in the
    Worker is in-memory only; do not use the file as an out-of-process
    handoff from it.
  - **In the Node E2E adapter** (`node dist/e2e-server.js`, the plain
    `node:http` process the Postgres persisted-session workflow starts) the
    filesystem is the host's, and the adapter defaults `MESSAGE_OUTBOX_FILE`
    to `products/erp/web/.e2e/outbox.jsonl`, which is gitignored and is where
    the Playwright `waitForOtp` reader looks.
  **The file sink is off unless you opt in explicitly.** It writes the whole
  message, including the OTP code in plain text, so it needs
  `MESSAGE_OUTBOX_OPT_IN=true` as well as `MESSAGE_OUTBOX_FILE`. Without the
  flag the capture sender keeps messages in memory and refuses the file; in
  production both `capture` and the file sink are refused outright. **The
  path is fixed, not caller-chosen:** the Node adapter always writes
  `products/erp/web/.e2e/outbox.jsonl` and ignores an inherited
  `MESSAGE_OUTBOX_FILE`, so no override can point the sink at a tracked or
  shared path. Use it only with a throwaway local database and no production
  credentials.
  Neither runtime serves that file over HTTP, and it is not a sign-up path.
  This constrained sink is the exception the owner approved in
  [`khni`'s ruling of 2 January](https://github.com/avuny/platform/issues/420#issuecomment-8309182237):
  local/test opt-in, documented, never the default and never production.
- **`live`** delivers for real, through Resend for email.

`console` and `capture` are refused outside `development`/`test`, so they
cannot be switched on in production by accident.

Optional **runtime** values for this local path — `LOG_LEVEL`, `DOCS_ENABLED`,
`TRUSTED_PROXY` — have safe defaults and can stay commented out.
`DISPATCHER_INVOKE_SECRET` is optional and fail-closed: unset leaves the
internal dispatch endpoint answering 404. The remaining variables in the
example file are CLI/deploy-only (`DATABASE_URL_MIGRATE`,
`DATABASE_URL_READONLY`, `SEED_ACTOR`, `GIT_SHA`, `MIGRATION_CONFIRM`) and are
not needed to run the API locally or to sign up.

## 5. OTP delivery, and why a human sign-up needs `live`

Sign-up is email only in the web UI (`D-AUTH-06`), and the code arrives by
email. That makes `MESSAGE_SENDER_MODE=live` a requirement for a human to
complete a sign-up locally:

- In **`console`** mode the API logs that a code was issued and does not
  print the code, so you cannot read it off the terminal.
- In **`capture`** mode the code is recorded in an in-memory store the
  tests read, and the current Worker entry exposes no route that would let
  you read that store over HTTP.
- In **`live`** mode the code is emailed through Resend, which needs
  `RESEND_API_KEY` and an `EMAIL_FROM` address **verified in your Resend
  account**. Without a verified sender the provider rejects the send.

So a human sign-up today needs a Resend key and a verified sender. That is
a real limitation of the local path, not a configuration trick, and it is
why the sign-up proof in CI runs against `capture` instead.

**Phone identifiers.** The API classifies email, phone and username
identifiers, but live phone delivery has no provider configured in this
repository: the Worker entry wires a sender that refuses phone delivery
with a named error (`products/erp/api/src/index.ts`). A phone sign-up
therefore cannot complete today. The web UI is email-only in any case.

## 6. Start the API and prove it

The API package has **no server `dev` script**: its `dev` script is a
TypeScript build watcher. Wrangler is a `devDependency` of
`products/erp/api`, so `pnpm install` already provides it; run it through
`npx wrangler` from the API directory, where `npx` resolves that installed
copy.

**Build the API and its workspace dependencies first.** Workspace packages
export `dist` only, and the Worker imports `@avuny/logger`,
`@avuny/messaging` and `@avuny/jobs` from their `dist`. The database build in
step 3 does not build those, so on a clean checkout Wrangler cannot resolve
the imports and `wrangler dev` fails:

```bash
cd "$(git rev-parse --show-toplevel)"          # step 4 left the shell in products/erp/api
pnpm --filter "@avuny/erp-api..." build
cd products/erp/api
npx wrangler dev --port 8787
```

`npx` uses the Wrangler installed in this package by `pnpm install`; it
downloads nothing extra, so the workspace install is the only step on this
page that needs network access.

Then prove the API is up:

```bash
curl http://localhost:8787/health
# {"ok":true}
```

**Verified at this commit: the Worker starts.** Run in a clean checkout at
`a2e0796617aec5cdc89abb6954e6f8ce36c05ef5`: `pnpm install --frozen-lockfile`, then
`pnpm --filter "@avuny/erp-api..." build`, a `.dev.vars` with the values in
step 4, then `npx wrangler dev --port 8787` on Wrangler 4.177.0. The first
request answered:

```text
HTTP/1.1 200 OK
Content-Length: 11
Content-Type: application/json

{"ok":true}
```

**Where the proof sits relative to `dev`.** The boot proof above was run at
`a2e07966`, a commit on PR #390's branch, and that commit is not an ancestor
of `dev`. PR #390 was squash-merged, so its content reached `dev` as
`a906c6c6360246a23760d35f81a10344647961dd`, which is an ancestor of `dev`.
The runbook and the API entry are identical at those two commits - `git diff
a2e07966 a906c6c6` is empty for both files - so reading `a906c6c6` on `dev`
shows exactly what was proven. `git merge-base --is-ancestor a2e07966 dev`
returns non-zero, and that is expected squash provenance, not a failed proof.

Earlier commits failed here. Until the entry was fixed,
`products/erp/api/src/index.ts` re-exported values that are not handlers and
the Workers runtime rejected the first of them (`Incorrect type for map
entry 'DISPATCHER_CRON'`), so `/health` never answered. The entry now
exports `createErpApiApp`, `createErpDispatcher`, `parseEnv` and their
types, plus `export default`; `DISPATCHER_INVOKE_PATH` is imported rather
than re-exported. Since #391 the entry also exports the Worker composition
itself: `createTrackedExecutionContext`, `createWorkerApp`,
`createWorkerComposition` and the `WorkerComposition` type, so a caller can
build the app, dispatcher and logger on one pool and close that pool.

**What that proof does not cover, and where this page stops.** `/health`
touches no database, so a 200 says the Worker is serving and `parseEnv`
accepted your `.dev.vars`, and nothing more. The rest of this runbook was
checked against the code but not executed end to end by the environment that
wrote it, because two things it needs are not available there: a Neon
development branch (step 2), and `MESSAGE_SENDER_MODE=live` with a
`RESEND_API_KEY` and a sender verified in Resend (step 5). Neither belongs
to the author of this page. With both, the path below is the one to follow;
if a step is wrong, that is where it will show.

The API also serves `/auth/*` at its root and, when `DOCS_ENABLED=true`,
`/openapi.json` and `/docs`.

## 7. Start the web app and sign up

```bash
pnpm --filter @avuny/erp-web dev
```

The `dev` script builds the app's workspace dependencies first and then
starts Vite. Vite's default port is **5173**, and the ERP web config does
not override it, so open **http://localhost:5173/sign-up**.

**How the browser reaches the API.** The web app calls `/api/...` on its
own origin. Vite proxies `/api` to `http://localhost:8787` and strips the
`/api` prefix before forwarding, so `/api/auth/send-otp` arrives at the
API as `/auth/send-otp`. The target can be overridden with
`ERP_API_ORIGIN`. Keeping the call same-origin is what keeps the refresh
cookie first-party.

**The sign-up flow**, in the order the UI asks for it:

1. **Email.** Enter an address; the API issues a challenge and emails a
   code (`MESSAGE_SENDER_MODE=live`, step 5).
2. **Code.** Enter the code from the email. A wrong or expired code is
   refused with a stable message key, and a resend inside the cooldown
   issues nothing.
3. **Password.** Choose a password. A weak password is refused before the
   verification proof is spent.
4. **Landing.** Sign-up creates the account and a session, and the app
   lands on the dashboard.

**Prove the session.** The dashboard reads the live identity from
`GET /auth/me` through the same proxy, and a successful read is the proof
that sign-up minted a session with the same key the API verifies with.

**A reload keeps the session when the refresh cookie is valid.** The access
token is memory-only (`products/erp/web/src/lib/session.ts`), so a reload or a
deep link starts with no token in memory. The `/_authenticated` parent awaits
`ensureSessionHydrated()` (`src/lib/session-bootstrap.ts`) before its guard
decision: one refresh of the httpOnly cookie installs the token, and the guard
then allows the navigation. With no valid cookie, or a revoked one, the guard
redirects to sign-in and keeps the return path. A transient refresh failure
also redirects for that navigation, and the next navigation retries, so a
reload taken while the API is restarting can still land on sign-in once. That
one-off redirect is not evidence that the session failed.

## 8. Current limitations

State these plainly rather than discovering them:

- **The dashboard is a shell.** Authentication is real — OTP, sign-up,
  session and `/auth/me` are implemented and tested — but the ERP domain
  screens are not built.
- **The authenticated shell exists and is thin.** `AppProviders`
  (`src/providers/index.tsx`, mounted by `src/main.tsx`) wraps the router with
  the language and theme providers, the UI labels bridge and the selected-org
  context, which holds an id only. `_authenticated` renders
  `AuthenticatedLayout`, the org sidebar block (#324), with `/dashboard` as
  the only authenticated route. There is no org switcher until membership
  data exists, and no admin area.
- **Mobile has a sign-up flow, not a product.** `products/erp/mobile` is an
  Expo Router shell with EN/AR RTL, theme roles, an email sign-in screen and
  the email → code → password sign-up flow (`src/app/(auth)/sign-up.tsx`,
  `src/features/auth-module/sign-up-screen.tsx` and `sign-up-flow.ts`, with the
  OTP-hook phases in `capture.config.json`). The flow is unit-tested and
  captured; it has **not** been run against a live API, a Neon branch or a real
  sender, which is the same gap AC1 names. Forgot-password still surfaces
  `auth.notConfigured` until that route lands, and the domain screens and the
  app-shell proof are not built.
- **Not built yet:** ERP domain screens, org membership and the org
  switcher, the books web port, a Docker Compose file, and a seed command.
- **The API runs locally but is not a deployed service.** It starts under
  `wrangler dev` and answers `/health` (verified at `a2e07966`, step 6; that
  commit is a PR head, not a `dev` commit, see step 6 on squash provenance);
  deployment, Hyperdrive/Neon client decisions and the jobs dispatcher's
  production prerequisites are separate work again.
- **Proof status.** Nothing here claims that issue #83 is complete or that
  version 0.1.0 is proven. #83's visual proof has open criteria, and the
  version bump follows proof, not this runbook.

## 9. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `pnpm: command not found` | Corepack is not enabled. Run `corepack enable` in the repository root; it installs the `packageManager` pin (`pnpm@11.25.0`). |
| Wrong Node version, or a package fails on syntax it should support | You are not on Node 22. Run `nvm use` in the repository root and check `node -v`. |
| `db:migrate` succeeds but the app sees no tables, or you migrated the wrong database | `drizzle.config.ts` reads `DATABASE_URL`. If you exported `DATABASE_URL_MIGRATE` instead, the script connected to nothing useful. Re-run with `DATABASE_URL` set to the development branch. |
| Startup refuses with a named variable | `parseEnv` failed closed. Read the variable name in the message; the four purpose secrets must each be at least 32 characters and all distinct. |
| Sign-up returns a CORS or origin error | `ALLOWED_ORIGINS` does not include the exact origin you opened, usually `http://localhost:5173`. Exact origins only — no paths, no wildcards. |
| No OTP email arrives | Either `MESSAGE_SENDER_MODE` is not `live` (console/capture never send), or `RESEND_API_KEY`/`EMAIL_FROM` is missing, or the sender is not verified in Resend. |
| `wrangler dev` fails with `Incorrect type for map entry 'DISPATCHER_CRON'` | You are on a commit from before the entry fix. The entry re-exported a non-handler value; update to a commit that contains the fix and rebuild. |
| `npx wrangler dev` fails resolving `@avuny/logger`, `@avuny/messaging` or `@avuny/jobs` | Those packages export `dist` only and nothing built them. Run `pnpm --filter "@avuny/erp-api..." build` from the repository root, then start Wrangler again. |
| `curl http://localhost:8787/health` fails | Wrangler is not running, is on another port, or `parseEnv` refused startup — read the Wrangler output for the variable it named. |
| Web loads but every `/api` call 404s or hits the wrong host | The proxy target is not where the API is. Set `ERP_API_ORIGIN` to the API origin and restart `pnpm --filter @avuny/erp-web dev`. |

## Related

- `products/erp/api/README.md`, `products/erp/web/README.md`,
  `products/erp/packages/db/README.md` — surface facts and pointers.
- `docs/plans/auth-build-plan.md` — the auth build plan.
- `AGENTS.md` in each folder — the rules for that path.
