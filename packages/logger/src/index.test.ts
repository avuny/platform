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

describe("non-plain instance redaction (#292 delta gate F-1/F-3)", () => {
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

  class ProviderResult {
    token = "class-token-secret"
    password = "class-password-secret"
    detail = { nested: { code: "class-code-secret" } }
    label = "kept"
  }

  it("redacts sensitive keys inside class instances at depth 3+", () => {
    const { lines, log } = capture()
    log.info(
      { wrap: { deeper: { deepest: { result: new ProviderResult() } } } },
      "class instance"
    )
    const raw = lines.join("")
    for (const secret of [
      "class-token-secret",
      "class-password-secret",
      "class-code-secret",
    ]) {
      expect(raw).not.toContain(secret)
    }
    const entry = JSON.parse(lines[0])
    const result = entry.wrap.deeper.deepest.result
    expect(result.token).toBe("[redacted]")
    expect(result.password).toBe("[redacted]")
    expect(result.detail.nested.code).toBe("[redacted]")
    expect(result.label).toBe("kept")
  })

  it("redacts class instances in Error custom properties and Maps/Sets", () => {
    const { lines, log } = capture()
    const boom = Object.assign(new Error("provider failed"), {
      result: new ProviderResult(),
    })
    log.error(
      {
        error: boom,
        byKey: new Map<string, unknown>([
          ["token", "map-token-secret"],
          ["nested", new ProviderResult()],
        ]),
        bag: new Set([new ProviderResult()]),
      },
      "containers"
    )
    const raw = lines.join("")
    expect(raw).not.toContain("map-token-secret")
    expect(raw).not.toContain("class-token-secret")
    const entry = JSON.parse(lines[0])
    expect(entry.error.result.token).toBe("[redacted]")
    expect(entry.byKey.token).toBe("[redacted]")
    expect(entry.byKey.nested.password).toBe("[redacted]")
    expect(entry.bag[0].token).toBe("[redacted]")
  })

  it("never invokes getters or toJSON while projecting", () => {
    const { lines, log } = capture()
    let invoked = false
    const hostile = {
      label: "kept",
      get token() {
        invoked = true
        return "getter-secret"
      },
      toJSON() {
        invoked = true
        return { password: "tojson-secret" }
      },
    }
    log.info({ hostile }, "hostile")
    expect(invoked).toBe(false)
    const raw = lines.join("")
    expect(raw).not.toContain("getter-secret")
    expect(raw).not.toContain("tojson-secret")
    const entry = JSON.parse(lines[0])
    expect(entry.hostile.token).toBe("[redacted]")
    expect(entry.hostile.label).toBe("kept")
  })

  it("scrubs the `to` recipient pair from message text", () => {
    const { lines, log } = capture()
    log.info("send failed to=+15551234567 retrying")
    const raw = lines.join("")
    expect(raw).not.toContain("+15551234567")
    expect(JSON.parse(lines[0]).msg).toContain("to=[redacted]")
  })
})

describe("circular Error graphs + hostile Map keys (#292 gate F-1/F-3)", () => {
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

  it("projects a self-referential Error to [circular] without throwing", () => {
    const { lines, log } = capture()
    const boom = new Error("self cycle token=self-secret") as Error & {
      self?: unknown
    }
    boom.self = boom
    expect(() => log.error({ error: boom }, "self")).not.toThrow()
    expect(() => log.error({ wrap: { error: boom } }, "nested")).not.toThrow()
    expect(lines.join("")).not.toContain("self-secret")
    const entry = JSON.parse(lines[0])
    expect(entry.error.message).toContain("[redacted]")
    // Nested (formatter path): the cycle projects explicitly.
    const nested = JSON.parse(lines[1])
    expect(nested.wrap.error.self).toBe("[circular]")
  })

  it("projects mutual Error cycles and cyclic causes bounded", () => {
    const { lines, log } = capture()
    const a = new Error("a failed") as Error & { other?: unknown; cause?: unknown }
    const b = new Error("b failed token=mutual-secret") as Error & {
      other?: unknown
      cause?: unknown
    }
    a.other = b
    b.other = a
    a.cause = b
    b.cause = a
    expect(() => log.error({ err: a }, "mutual")).not.toThrow()
    expect(() => log.error({ wrap: { err: a } }, "nested")).not.toThrow()
    expect(lines.join("")).not.toContain("mutual-secret")
    const nested = JSON.parse(lines[1])
    expect(nested.wrap.err.other.other).toBe("[circular]")
  })

  it("never coerces non-string Map keys", () => {
    const { lines, log } = capture()
    let invoked = false
    const hostileKey = {
      toString() {
        invoked = true
        return "hostile-key-secret"
      },
    }
    const throwingKey = {
      [Symbol.toPrimitive]() {
        invoked = true
        throw new Error("coercion boom")
      },
    }
    expect(() =>
      log.info(
        {
          byKey: new Map<unknown, unknown>([
            [hostileKey, "dropped-1"],
            [throwingKey, "dropped-2"],
            ["kept", "kept-value"],
          ]),
        },
        "map keys"
      )
    ).not.toThrow()
    expect(invoked).toBe(false)
    const raw = lines.join("")
    expect(raw).not.toContain("hostile-key-secret")
    const entry = JSON.parse(lines[0])
    expect(entry.byKey).toEqual({ kept: "kept-value" })
  })
})

describe("hostile collections (#292 gate F-1/F-4)", () => {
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

  it("never invokes an array-index accessor or custom iterator", () => {
    const { lines, log } = capture()
    let invoked = false
    const hostile: unknown[] = ["kept"]
    Object.defineProperty(hostile, "1", {
      enumerable: true,
      get() {
        invoked = true
        return "unlabelled-secret-value"
      },
    })
    hostile.length = 2
    Object.defineProperty(hostile, Symbol.iterator, {
      value() {
        invoked = true
        throw new Error("iterator boom")
      },
    })
    expect(() => log.info({ hostile }, "array")).not.toThrow()
    expect(invoked).toBe(false)
    expect(lines.join("")).not.toContain("unlabelled-secret-value")
    expect(JSON.parse(lines[0]).hostile).toEqual(["kept", "[accessor]"])
  })

  it("traverses Maps/Sets intrinsically, ignoring iterator overrides", () => {
    const { lines, log } = capture()
    let invoked = false
    class HostileMap extends Map<string, unknown> {
      override entries(): MapIterator<[string, unknown]> {
        invoked = true
        throw new Error("entries boom")
      }
      override [Symbol.iterator](): MapIterator<[string, unknown]> {
        invoked = true
        throw new Error("iterator boom")
      }
    }
    class HostileSet extends Set<unknown> {
      override values(): SetIterator<unknown> {
        invoked = true
        throw new Error("values boom")
      }
      override [Symbol.iterator](): SetIterator<unknown> {
        invoked = true
        throw new Error("iterator boom")
      }
    }
    const map = new HostileMap([["password", "map-secret"], ["kept", 1]])
    const set = new HostileSet([{ token: "set-secret" }, "kept"])
    expect(() => log.info({ map, set }, "collections")).not.toThrow()
    expect(invoked).toBe(false)
    const raw = lines.join("")
    expect(raw).not.toContain("map-secret")
    expect(raw).not.toContain("set-secret")
    const entry = JSON.parse(lines[0])
    expect(entry.map).toEqual({ password: "[redacted]", kept: 1 })
    expect(entry.set).toEqual([{ token: "[redacted]" }, "kept"])
  })

  it("projects typed-array numeric indices (documented behaviour)", () => {
    const { lines, log } = capture()
    log.info({ bytes: new Uint8Array([1, 2]) }, "typed")
    expect(JSON.parse(lines[0]).bytes).toEqual({ "0": 1, "1": 2 })
  })
})

describe("hostile Error + quoted secrets + sparse arrays (#292 gate F-1/F-2/F-3)", () => {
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

  it("never invokes Error accessors and survives a frozen Error", () => {
    const { lines, log } = capture()
    let invoked = false
    const hostile = new Error("hostile token=err-secret-1")
    Object.defineProperty(hostile, "detail", {
      enumerable: true,
      get() {
        invoked = true
        throw new Error("getter boom")
      },
    })
    Object.defineProperty(hostile, "cause", {
      enumerable: true,
      get() {
        invoked = true
        throw new Error("cause getter boom")
      },
    })
    const frozen = Object.freeze(new Error("frozen failure"))
    expect(() => log.error({ error: hostile }, "hostile")).not.toThrow()
    expect(() => log.error({ err: frozen }, "frozen")).not.toThrow()
    expect(invoked).toBe(false)
    const raw = lines.join("")
    expect(raw).not.toContain("err-secret-1")
    const entry = JSON.parse(lines[0])
    expect(entry.error.detail).toBe("[accessor]")
    expect(entry.error.message).toContain("Caused by: [accessor]")
    expect(JSON.parse(lines[1]).err.message).toBe("frozen failure")
  })

  it("scrubs JSON-quoted secrets, structured msg and Error string props", () => {
    const { lines, log } = capture()
    const boom = Object.assign(
      new Error('provider said {"token":"json-secret-1"}'),
      { note: "retry with password=hunter2-secret" }
    )
    log.error(
      { error: boom, msg: "token=msg-secret-1", nested: { msg: '{"otp":"123456"}' } },
      'direct {"secret":"direct-secret-1"} and {\\"cookie\\":\\"escaped-secret-1\\"}'
    )
    const raw = lines.join("")
    for (const secret of [
      "json-secret-1",
      "hunter2-secret",
      "msg-secret-1",
      "123456",
      "direct-secret-1",
      "escaped-secret-1",
    ]) {
      expect(raw).not.toContain(secret)
    }
    expect(raw).toContain("[redacted]")
  })

  it("bounds sparse-array projection with a truncation marker", () => {
    const { lines, log } = capture()
    const sparse: unknown[] = []
    sparse.length = 1_000_000
    sparse[0] = "kept"
    expect(() => log.info({ sparse }, "sparse")).not.toThrow()
    const entry = JSON.parse(lines[0])
    expect(entry.sparse).toHaveLength(1001)
    expect(entry.sparse[0]).toBe("kept")
    expect(entry.sparse[1000]).toBe("[truncated]")
  })
})

describe("format arguments + hostile Date (#292 delta gate P1/P2)", () => {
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

  it("scrubs secrets assembled by %s interpolation, both signatures", () => {
    const { lines, log } = capture()
    log.info("verification code %s", "123456")
    log.info({ attempt: 1 }, "token is %s for %s", "tok-format-1", "user@example.com")
    log.info("payload %j", { token: "tok-format-2", ok: true })
    log.info("count %d of %s", 3, "items")
    const raw = lines.join("")
    for (const secret of ["123456", "tok-format-1", "user@example.com", "tok-format-2"]) {
      expect(raw).not.toContain(secret)
    }
    const entries = lines.map((l) => JSON.parse(l))
    expect(entries[0].msg).toContain("[redacted]")
    expect(entries[3].msg).toBe("count 3 of items")
  })

  it("never invokes customised Date methods/accessors", () => {
    const { lines, log } = capture()
    let invoked = false
    const customised = new Date("2026-12-28T00:00:00.000Z")
    Object.defineProperty(customised, "toISOString", {
      value: () => "token=date-secret-1",
    })
    const accessor = new Date("2026-12-28T00:00:00.000Z")
    Object.defineProperty(accessor, "getTime", {
      get() {
        invoked = true
        throw new Error("date getter boom")
      },
    })
    expect(() =>
      log.info({ customised, accessor, plain: new Date("2026-12-28T01:02:03.000Z") }, "dates")
    ).not.toThrow()
    expect(invoked).toBe(false)
    const raw = lines.join("")
    expect(raw).not.toContain("date-secret-1")
    const entry = JSON.parse(lines[0])
    expect(entry.customised).toBe("2026-12-28T00:00:00.000Z")
    expect(entry.accessor).toBe("2026-12-28T00:00:00.000Z")
    expect(entry.plain).toBe("2026-12-28T01:02:03.000Z")
  })
})

describe("phone recipients + projection budget + numeric coercion (#292 delta gate)", () => {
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

  it("masks phone recipients in assembled messages, last two digits only", () => {
    const { lines, log } = capture()
    log.info("message sent to %s", "+1-212-555-0199")
    log.info({ attempt: 1 }, "sms to %s failed", "+44 20 7946 0958")
    log.info("recipient 2125550199 unreachable")
    log.info({ note: "delivered to +20 100 123 4567" }, "structured")
    log.info("retry window 2026-12-28 count 3")
    const raw = lines.join("")
    for (const secret of ["212-555-0199", "2125550199", "7946 0958", "100 123 4567"]) {
      expect(raw).not.toContain(secret)
    }
    const entries = lines.map((l) => JSON.parse(l))
    expect(entries[0].msg).toBe("message sent to [redacted]99")
    expect(entries[1].msg).toBe("sms to [redacted]58 failed")
    expect(entries[2].msg).toBe("recipient [redacted]99 unreachable")
    expect(entries[3].note).toBe("delivered to [redacted]67")
    expect(entries[4].msg).toBe("retry window 2026-12-28 count 3")
  })

  it("bounds Map/Set/object projection with truncation markers", () => {
    const { lines, log } = capture()
    const bigMap = new Map(
      Array.from({ length: 1500 }, (_, i) => [`k${i}`, i] as const)
    )
    const bigSet = new Set(Array.from({ length: 1500 }, (_, i) => i))
    const bigObject: Record<string, number> = {}
    for (let i = 0; i < 1500; i += 1) bigObject[`k${i}`] = i
    log.info({ bigMap, bigSet, bigObject }, "bounded")
    const entry = JSON.parse(lines[0])
    expect(Object.keys(entry.bigMap)).toHaveLength(1001)
    expect(entry.bigMap["[truncated]"]).toBe(true)
    expect(entry.bigSet).toHaveLength(1001)
    expect(entry.bigSet[1000]).toBe("[truncated]")
    expect(Object.keys(entry.bigObject)).toHaveLength(1001)
    expect(entry.bigObject["[truncated]"]).toBe(true)
  })

  it("bounds Map iteration when non-string keys come first", () => {
    const { lines, log } = capture()
    // Gate P2: counting only projected string keys let a Map of
    // arbitrarily many non-string keys iterate unbounded. Every
    // entry examined now counts toward the candidate budget, so
    // iteration stops with a truncation marker and a string key
    // past the budget is never visited or projected.
    const hostile = new Map<unknown, unknown>()
    hostile.set("early", 1)
    for (let i = 0; i < 5000; i += 1) hostile.set({ i }, i)
    hostile.set("late", 2)
    log.info({ hostile }, "bounded map candidates")
    const entry = JSON.parse(lines[0])
    expect(entry.hostile.early).toBe(1)
    expect(entry.hostile["[truncated]"]).toBe(true)
    expect(entry.hostile.late).toBeUndefined()
    expect(Object.keys(entry.hostile)).toHaveLength(2)
    expect(lines[0]).not.toContain("late")
  })

it("stops enumerating descriptors at the cap, not after the whole object", () => {
    const { lines, log } = capture()
    // Work-bound proof (gate P2): a Proxy counts every
    // getOwnPropertyDescriptor trap. Eager
    // Object.getOwnPropertyDescriptors would fire it for all
    // 5000 keys; bounded enumeration stops just past the
    // 1000 cap (one descriptor read per candidate key).
    const target: Record<string, number> = {}
    for (let i = 0; i < 5000; i += 1) target[`k${i}`] = i
    let descriptorReads = 0
    const counted = new Proxy(target, {
      getOwnPropertyDescriptor(t, key) {
        descriptorReads += 1
        return Reflect.getOwnPropertyDescriptor(t, key)
      },
    })
    const bigError = new Error("bounded error") as Error &
      Record<string, number>
    for (let i = 0; i < 5000; i += 1) bigError[`k${i}`] = i
    log.info({ counted, error: bigError }, "bounded work")
    const entry = JSON.parse(lines[0])
    expect(descriptorReads).toBeLessThanOrEqual(2002)
    expect(Object.keys(entry.counted)).toHaveLength(1001)
    expect(entry.counted["[truncated]"]).toBe(true)
    expect(entry.error["[truncated]"]).toBe(true)
    expect(Object.keys(entry.error).length).toBeLessThanOrEqual(1004)
  })

  it("bounds descriptor reads when non-enumerable keys come first", () => {
    const { lines, log } = capture()
    // Gate P2: for...in checks every own key's descriptor to
    // decide enumerability, so 5000 non-enumerable keys ahead of
    // the first enumerable one forced 5000 descriptor traps
    // before the item cap could apply. Candidate keys examined
    // are now capped (non-enumerable counting toward the
    // budget) on both the object and Error paths, with a
    // truncation marker when the budget is exhausted.
    const target: Record<string, number> = {}
    for (let i = 0; i < 5000; i += 1) {
      Object.defineProperty(target, `hidden${i}`, { value: i })
    }
    target.visible = 1
    let objectReads = 0
    const counted = new Proxy(target, {
      getOwnPropertyDescriptor(t, key) {
        objectReads += 1
        return Reflect.getOwnPropertyDescriptor(t, key)
      },
    })
    const hostileError = new Error("hidden error") as Error &
      Record<string, number>
    for (let i = 0; i < 5000; i += 1) {
      Object.defineProperty(hostileError, `hidden${i}`, { value: i })
    }
    hostileError.visible = 1
    let errorReads = 0
    const countedError = new Proxy(hostileError, {
      getOwnPropertyDescriptor(t, key) {
        errorReads += 1
        return Reflect.getOwnPropertyDescriptor(t, key)
      },
    })
    log.info({ counted, error: countedError }, "bounded candidates")
    const entry = JSON.parse(lines[0])
    expect(objectReads).toBeLessThanOrEqual(2000)
    expect(entry.counted["[truncated]"]).toBe(true)
    expect(entry.counted.visible).toBeUndefined()
    // Error path adds only the fixed type/message/stack/cause
    // descriptor reads on top of the same candidate budget.
    expect(errorReads).toBeLessThanOrEqual(2010)
    expect(entry.error["[truncated]"]).toBe(true)
    expect(entry.error.visible).toBeUndefined()
    expect(entry.error.message).toBe("hidden error")
  })

  it("bounds descriptor work, not the eager own-key list (named residual)", () => {
    const { lines, log } = capture()
    // Gate F-1: Reflect.ownKeys returns the complete key array
    // before the candidate cap applies — for a Proxy and for an
    // ordinary object alike; no JS API enumerates own keys
    // lazily. This test distinguishes the two bounds: the
    // ownKeys list itself is O(N) (counted here, residual named
    // in README/code), while descriptor reads and projected
    // output stay capped.
    const target: Record<string, number> = {}
    for (let i = 0; i < 5000; i += 1) target[`k${i}`] = i
    let ownKeysCalls = 0
    let ownKeysReturned = 0
    let descriptorReads = 0
    const counted = new Proxy(target, {
      ownKeys(t) {
        ownKeysCalls += 1
        const keys = Reflect.ownKeys(t)
        ownKeysReturned = keys.length
        return keys
      },
      getOwnPropertyDescriptor(t, key) {
        descriptorReads += 1
        return Reflect.getOwnPropertyDescriptor(t, key)
      },
    })
    const ordinary: Record<string, number> = {}
    for (let i = 0; i < 5000; i += 1) ordinary[`k${i}`] = i
    log.info({ counted, ordinary }, "eager key list residual")
    const entry = JSON.parse(lines[0])
    expect(ownKeysCalls).toBe(1)
    expect(ownKeysReturned).toBe(5000)
    expect(descriptorReads).toBeLessThanOrEqual(2000)
    expect(Object.keys(entry.counted)).toHaveLength(1001)
    expect(entry.counted["[truncated]"]).toBe(true)
    expect(Object.keys(entry.ordinary)).toHaveLength(1001)
    expect(entry.ordinary["[truncated]"]).toBe(true)
  })

  it("never invokes conversion hooks for numeric format specifiers", () => {
    const { lines, log } = capture()
    let invoked = false
    const hostile = {}
    Object.defineProperty(hostile, Symbol.toPrimitive, {
      get() {
        invoked = true
        throw new Error("coercion boom")
      },
    })
    const info = log.info.bind(log) as (...args: unknown[]) => void
    expect(() =>
      info("d=%d i=%i f=%f n=%d", hostile, hostile, hostile, 7)
    ).not.toThrow()
    expect(invoked).toBe(false)
    const entry = JSON.parse(lines[0])
    expect(entry.msg).toBe("d=NaN i=NaN f=NaN n=7")
  })
})
