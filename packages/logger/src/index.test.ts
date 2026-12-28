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

describe("error serialisation + redaction (#292, parent #136)", () => {
  function capture() {
    const lines: string[] = [];
    const destination = {
      write(chunk: string) {
        lines.push(chunk);
      },
    };
    const log = createLogger({ level: "info" }, destination);
    return { lines, log };
  }

  it("serialises Error message/stack under both `error` and `err`", () => {
    const { lines, log } = capture();
    const boom = new Error("kaboom-292");
    log.error({ error: boom }, "under error");
    log.error({ err: boom }, "under err");

    const [a, b] = lines.map((l) => JSON.parse(l));
    for (const entry of [a, b]) {
      const serialised = entry.error ?? entry.err;
      expect(serialised.message).toBe("kaboom-292");
      expect(serialised.stack).toContain("kaboom-292");
      expect(serialised.type).toBe("Error");
    }
  });

  it("redacts sensitive fields top-level, nested, and on the error", () => {
    const { lines, log } = capture();
    const boom = Object.assign(new Error("with secrets"), {
      code: "123456",
      identifier: "user@example.com",
    });
    log.error(
      {
        error: boom,
        code: "654321",
        otp: "111111",
        nested: { token: "tok-secret", deeper: { password: "pw-secret" } },
      },
      "redaction"
    );

    const raw = lines.join("");
    for (const secret of [
      "123456",
      "user@example.com",
      "654321",
      "111111",
      "tok-secret",
      "pw-secret",
    ]) {
      expect(raw).not.toContain(secret);
    }
    const entry = JSON.parse(lines[0]);
    expect(entry.code).toBe("[redacted]");
    expect(entry.otp).toBe("[redacted]");
    expect(entry.nested.token).toBe("[redacted]");
    expect(entry.nested.deeper.password).toBe("[redacted]");
    expect(entry.error.code).toBe("[redacted]");
    expect(entry.error.identifier).toBe("[redacted]");
    expect(entry.error.message).toBe("with secrets");
  });
});
