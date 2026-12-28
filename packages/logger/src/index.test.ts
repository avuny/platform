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

describe("any-depth redaction + text scrub (#292 gate cure, parent #136 §7)", () => {
  function capture() {
    const lines: string[] = []
    const destination = {
      write(chunk: string) {
        lines.push(chunk)
      },
    }
    const log = createLogger({ level: "info" }, destination)
    return { lines, log }
  }

  const KEYS = [
    "password",
    "code",
    "otp",
    "token",
    "accessToken",
    "refreshToken",
    "authorization",
    "cookie",
    "secret",
    "identifier",
    "email",
    "phone",
    "link",
    "tokenEncrypted",
    "hash",
    "identifierHmac",
  ] as const

  it("redacts every §7 key at root, depth 1, 2 and 3+", () => {
    const { lines, log } = capture()
    const payload: Record<string, unknown> = {}
    for (const key of KEYS) {
      payload[key] = `root-${key}-secret`
      payload[`wrap-${key}`] = {
        [key]: `d1-${key}-secret`,
        deeper: { [key]: `d2-${key}-secret`, deepest: { [key]: `d3-${key}-secret` } },
      }
    }
    log.info(payload, "depths")
    const raw = lines.join("")
    for (const key of KEYS) {
      for (const prefix of ["root", "d1", "d2", "d3"]) {
        expect(raw).not.toContain(`${prefix}-${key}-secret`)
      }
    }
    const entry = JSON.parse(lines[0])
    expect(entry.accessToken).toBe("[redacted]")
    expect(entry["wrap-token"].deeper.deepest.token).toBe("[redacted]")
  })

  it("redacts sensitive custom props nested on the error and its cause message", () => {
    const { lines, log } = capture()
    const cause = new Error("provider failed token=cause-secret-1")
    const boom = Object.assign(new Error("outer failed"), {
      cause,
      detail: { nested: { deeper: { password: "err-pw-secret" } } },
    })
    log.error({ error: boom }, "cause chain")
    const raw = lines.join("")
    expect(raw).not.toContain("cause-secret-1")
    expect(raw).not.toContain("err-pw-secret")
    const entry = JSON.parse(lines[0])
    expect(entry.error.detail.nested.deeper.password).toBe("[redacted]")
    expect(entry.error.message).toContain("[redacted]")
  })

  it("scrubs secrets from error message/stack and from the log message", () => {
    const { lines, log } = capture()
    const jwt =
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturepart"
    const boom = new Error(
      `send failed otp=987654 to user@example.com Bearer abc.def-123 ${jwt}`
    )
    log.error({ error: boom }, "otp is 456789 for user@example.com")
    const raw = lines.join("")
    for (const secret of ["987654", "456789", "user@example.com", "abc.def-123", jwt]) {
      expect(raw).not.toContain(secret)
    }
    const entry = JSON.parse(lines[0])
    expect(entry.msg).toContain("[redacted]")
    expect(entry.error.stack).not.toContain("987654")
  })

  it("keeps non-sensitive fields and survives circular payloads", () => {
    const { lines, log } = capture()
    const payload: Record<string, unknown> = { requestId: "req-1", status: 200 }
    payload.self = payload
    log.info(payload, "circular")
    const entry = JSON.parse(lines[0])
    expect(entry.requestId).toBe("req-1")
    expect(entry.status).toBe(200)
    expect(entry.self).toBe("[circular]")
  })
})
