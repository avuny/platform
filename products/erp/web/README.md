# erp web

ERP web surface scaffold (issue #31): TanStack Router shell with
EN/AR RTL, dark/light theme roles in `src/global.css`, and the
email-only sign-in shell. Domain screens land in later slices.

```sh
pnpm --filter @avuny/erp-web dev
pnpm --filter @avuny/erp-web build
pnpm --filter @avuny/erp-web test
```

Auth is a named stub until `@avuny/auth/contracts` and the erp/api
OpenAPI merge; UI primitives arrive with `@avuny/web-ui` (#35/#36).
See `AGENTS.md` in this folder and `docs/frontend-standards.md`.
