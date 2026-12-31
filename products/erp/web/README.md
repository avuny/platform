# erp web

ERP web surface scaffold (issue #31): TanStack Router shell with
EN/AR RTL, dark/light theme roles in `src/global.css`, and the
email-only sign-in shell. Domain screens land in later slices.

```sh
pnpm --filter @avuny/erp-web dev
pnpm --filter @avuny/erp-web build
pnpm --filter @avuny/erp-web test
pnpm --filter @avuny/erp-web e2e
```

Workspace packages export `dist` only (#164), so `dev` builds
this app's workspace dependencies first; after editing a package
such as `@avuny/web-ui`, rebuild it (`pnpm --filter @avuny/web-ui
build`) or restart `dev` to pick the change up.

`e2e` is the Playwright smoke + axe harness for the existing
routes (issue #115): EN/AR x dark/light, captures in `captures/`,
`/api/**` intercepted in the browser — in-memory labelled, no
persisted-OTP or session claim. First run needs
`playwright install chromium` in this package.

## Browser requirements

Cookie-writing auth operations (sign-in, sign-up, session
refresh) require the Web Locks API (`navigator.locks`) in a
secure context — the modern-browser floor approved in owner
decision 6 (31 Dec 2026). Where Web Locks is unavailable the
operation fails closed: no request is sent, a clear retryable
error is shown, and the existing session is left untouched.
There is no fallback serialisation, and browsers without Web
Locks are not supported for these operations.

See `AGENTS.md` in this folder and `docs/frontend-standards.md`.
