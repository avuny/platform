import { describe, expect, it } from "vitest"
import {
  assertLocalTestDatabase,
  assertSafeTestDatabase,
  assertServerReportedTestDatabase,
} from "./safe-database.js"

describe("assertSafeTestDatabase", () => {
  it("accepts a local test database", () => {
    expect(() =>
      assertSafeTestDatabase("postgres://test:test@localhost:5432/avuny_test", {}),
    ).not.toThrow()
    expect(() =>
      assertSafeTestDatabase("postgres://test:test@postgres:5432/erp-e2e", {}),
    ).not.toThrow()
  })

  it("refuses a database whose name carries no test/e2e segment", () => {
    expect(() =>
      assertSafeTestDatabase("postgres://test:test@localhost:5432/avuny", {}),
    ).toThrow(/must contain "test" or "e2e"/)
    // A substring is not a segment: "latest" must not pass.
    expect(() =>
      assertSafeTestDatabase("postgres://test:test@localhost:5432/latest", {}),
    ).toThrow(/must contain "test" or "e2e"/)
  })

  it("refuses a remote host without explicit opt-in", () => {
    const url = "postgres://test:test@db.example.com:5432/avuny_test"
    expect(() => assertSafeTestDatabase(url, {})).toThrow(/remote host/)
    expect(() =>
      assertSafeTestDatabase(url, { TEST_DB_ALLOW_REMOTE: "1" }),
    ).not.toThrow()
  })

  it("does not inherit books' Neon proxy hosts", () => {
    expect(() =>
      assertSafeTestDatabase(
        "postgres://test:test@db.localtest.me:5432/avuny_test",
        {},
      ),
    ).toThrow(/remote host/)
  })

  it("refuses an invalid URL", () => {
    expect(() => assertSafeTestDatabase("not a url", {})).toThrow(
      /not a valid URL/,
    )
  })
})

describe("assertLocalTestDatabase", () => {
  it("accepts local hosts and refuses remote ones with no escape hatch", () => {
    expect(() =>
      assertLocalTestDatabase("postgres://test:test@127.0.0.1:5432/avuny_test"),
    ).not.toThrow()
    expect(() =>
      assertLocalTestDatabase("postgres://test:test@db.example.com:5432/avuny_test"),
    ).toThrow(/TEST_DB_ALLOW_REMOTE does not apply/)
  })
})

describe("assertServerReportedTestDatabase", () => {
  it("checks the server-reported name, not the connection string", () => {
    expect(() => assertServerReportedTestDatabase("avuny_test")).not.toThrow()
    expect(() => assertServerReportedTestDatabase("avuny")).toThrow(
      /server-reported name/,
    )
  })
})
