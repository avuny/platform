import { describe, expect, it } from "vitest"
import { applyEnvDefaults, requireTestDatabaseUrl, unitTestEnv } from "./test-env.js"

describe("unitTestEnv", () => {
  it("points the database at a host that resolves nowhere", () => {
    const env = unitTestEnv()
    expect(env.NODE_ENV).toBe("test")
    expect(env.DATABASE_URL).toContain(".invalid")
    expect(env.MESSAGE_SENDER_MODE).toBe("capture")
  })

  it("lets explicit overrides win", () => {
    expect(unitTestEnv({ LOG_LEVEL: "error" }).LOG_LEVEL).toBe("error")
  })
})

describe("applyEnvDefaults", () => {
  it("fills missing variables and never overrides set ones", () => {
    const env: Record<string, string | undefined> = { A: "shell", B: undefined }
    applyEnvDefaults(env, { A: "default", B: "default", C: "default" })
    expect(env).toEqual({ A: "shell", B: "default", C: "default" })
  })
})

describe("requireTestDatabaseUrl", () => {
  it("refuses a missing URL and an unsafe one, returns a safe one", () => {
    expect(() => requireTestDatabaseUrl({})).toThrow(/not set/)
    expect(() =>
      requireTestDatabaseUrl({
        TEST_DATABASE_URL: "postgres://test:test@localhost:5432/avuny",
      }),
    ).toThrow(/must contain "test" or "e2e"/)
    const url = "postgres://test:test@localhost:5432/avuny_test"
    expect(requireTestDatabaseUrl({ TEST_DATABASE_URL: url })).toBe(url)
  })
})
