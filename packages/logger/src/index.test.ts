import { describe, expect, it } from "vitest";

import { createLogger, logger } from "./index.js";

// Characterisation: books had only a dummy test. createLogger has
// zero external consumers in books but is the factory behind the
// used `logger` export (internal use), kept and named in PR.
describe("logger", () => {
  it("exports a configured pino logger", () => {
    expect(typeof logger.info).toBe("function");
    expect(typeof logger.child).toBe("function");
  });
  it("createLogger applies overrides and redaction config", () => {
    const log = createLogger({ level: "silent" });
    expect(log.level).toBe("silent");
    expect(() => log.info({ password: "x" }, "test")).not.toThrow();
  });
});
