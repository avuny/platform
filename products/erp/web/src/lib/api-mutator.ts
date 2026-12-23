import { createFetchMutator } from "@avuny/api-client/mutator";
import { getAccessToken } from "./session.js";

// Host wiring for the generated erp/api client (issue #50): the
// kit mutator owns envelope/error normalisation; this host injects
// the same-origin /api proxy base and the memory-only access
// token. Locale: server fills msg per Accept-Language; host i18n
// owns the current language once sign-in integration lands
// (#35/#36) — until then no header is sent and the api defaults.
export const customInstance = createFetchMutator({
  baseUrl: "/api",
  getAccessToken,
});
