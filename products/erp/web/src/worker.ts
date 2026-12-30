/**
 * The web Worker's only job: keep the browser on the web origin
 * (books `apps/web` shape, issue #324).
 *
 * With `/api/*` forwarded here over a service binding, the refresh
 * cookie is set and sent on the web origin and the browser never
 * needs to see the API hostname at all.
 *
 * One named divergence from books: books forwards the request
 * unstripped because its API serves under `/api/*`; erp/api serves
 * at its root (`/auth/*`), so the `/api` prefix is stripped here —
 * the same rewrite `vite.config.ts` applies in the dev/preview
 * proxy. The response is returned without being read, rebuilt or
 * copied: buffering a body or reconstructing a Response is how a
 * proxy silently drops streaming and collapses several
 * `Set-Cookie` headers into one.
 */

/** The bindings this Worker needs, spelled locally so the web app takes no Workers type dependency. */
export interface WebWorkerEnv {
  /** Service binding to the API Worker (`avuny-erp-api`), see wrangler.jsonc. */
  API: { fetch(request: Request): Promise<Response> };
  /** The static assets binding Cloudflare provides for this Worker. */
  ASSETS: { fetch(request: Request): Promise<Response> };
}

/** `/api` and anything under it is the API's; everything else is the app's. */
export const isApiPath = (pathname: string): boolean =>
  pathname === "/api" || pathname.startsWith("/api/");

/** The API-root path for a browser `/api/*` path (`/api` itself maps to `/`). */
export const stripApiPrefix = (pathname: string): string =>
  pathname === "/api" ? "/" : pathname.slice("/api".length);

export default {
  async fetch(request: Request, env: WebWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (isApiPath(url.pathname)) {
      url.pathname = stripApiPrefix(url.pathname);
      return env.API.fetch(new Request(url, request));
    }
    // `assets.run_worker_first` only wakes this Worker for `/api/*`, so this branch is the safety
    // net for a future change to that list rather than the normal path for a page request.
    return env.ASSETS.fetch(request);
  },
};
