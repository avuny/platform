import { createFetchMutator } from "@avuny/api-client/mutator";
import { i18next } from "../i18n/index.js";
import { getAccessToken } from "./session.js";

// Host wiring for the generated erp/api client (issue #50): the
// kit mutator owns envelope/error normalisation; this host injects
// the same-origin /api proxy base and the memory-only access
// token and the current host language, so the server fills `msg`
// per Accept-Language; screens still render host i18n keys mapped
// from the stable server code, never the server `msg`.
export const customInstance = createFetchMutator({
  baseUrl: "/api",
  getAccessToken,
  getLocale: () => i18next.language,
});
