# @avuny/erp-web

The ERP web surface: TanStack Router with EN/AR RTL, dark/light theme
roles in `src/global.css`, the auth module (sign-in and the three-step
sign-up), and the authenticated dashboard shell. Domain screens land in
later slices.

**Running it locally, the `/api` proxy, and the sign-up flow end to end:
see the runbook in [`../README.md`](../README.md).** This file carries only
what is specific to the web surface.

```sh
pnpm --filter @avuny/erp-web dev     # builds workspace deps, then Vite on 5173
pnpm --filter @avuny/erp-web build
pnpm --filter @avuny/erp-web test
pnpm --filter @avuny/erp-web e2e
```

Workspace packages export `dist` only (#164), so `dev` builds this app's
workspace dependencies first; after editing a package such as
`@avuny/web-ui`, rebuild it (`pnpm --filter @avuny/web-ui build`) or
restart `dev` to pick the change up.

`e2e` is the Playwright smoke + axe harness (issue #115): EN/AR x
dark/light, captures in `captures/`, `/api/**` intercepted in the browser —
in-memory labelled, no persisted-OTP or session claim. First run needs
`playwright install chromium` in this package.

Authentication is **not** a stub: the sign-in and sign-up flows call the
real API through the Vite `/api` proxy, and the dashboard reads the live
identity from `GET /auth/me`. What is still a shell is the dashboard's
content, not its auth.

## Browser requirements

Cookie-writing auth operations (sign-in, sign-up, session
refresh) require the Web Locks API (`navigator.locks`) in a
secure context — the modern-browser floor approved in owner
decision 6 (31 Dec 2026). Where Web Locks is unavailable the
operation fails closed: no request is sent, a clear retryable
error is shown, and the existing session is left untouched.
There is no fallback serialisation, and browsers without Web
Locks are not supported for these operations.

See `AGENTS.md` in this folder and
`docs/frontend-standards.md`.
