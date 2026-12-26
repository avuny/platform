// Persisted-tier global setup (issue #83): clear the capture-sink
// outbox only. Database reset/migrate lives in the API webServer
// command before the API starts; nothing is dropped here.
import { rm } from "node:fs/promises";

import { assertLocalApi, apiOrigin, outboxFile } from "./support/env.js";

export default async function globalSetup(): Promise<void> {
  assertLocalApi(apiOrigin);
  await rm(outboxFile, { force: true });
}
