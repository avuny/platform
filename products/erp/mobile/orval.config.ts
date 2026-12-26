import { defineConfig } from "orval";

// Generated client for erp/api (issue #50 kit, #36 mobile auth
// swap). Input is the committed OpenAPI snapshot; output under
// src/api/ is Orval-generated, committed, and never hand-written
// or hand-edited — regenerate with root `pnpm codegen` (CI drift
// step fails on diff). Same shape as erp/web: react-query client,
// `single` mode, fetch mutator from @avuny/api-client. Only
// *-api.ts wrappers may import the generated client.
export default defineConfig({
  erp: {
    input: "../api/openapi.json",
    output: {
      target: "src/api/index.ts",
      schemas: "src/api/model",
      client: "react-query",
      mode: "single",
      override: {
        mutator: {
          path: "./src/lib/api-mutator.ts",
          name: "customInstance",
        },
      },
    },
  },
});
