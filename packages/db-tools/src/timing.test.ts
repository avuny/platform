import { describe, expect, it } from "vitest"
// Ported from books apps/server/src/api/db-timing.spec.ts (#49), minus
// the isTimedRoute cases: the timed-route list is books api code, not
// db tooling, and does not migrate.
import { neonRegionOf, newDbTimingScope, recordDbCall, runWithDbTiming, timed } from "./timing.js"

describe("db timing", () => {
  it("accumulates calls inside a scope and ignores calls outside one", async () => {
    recordDbCall("http", 99) // no scope open: ignored
    const scope = newDbTimingScope()
    await runWithDbTiming(scope, async () => {
      recordDbCall("http", 10)
      recordDbCall("http", 30)
      await timed("tx", async () => undefined)
    })
    expect(scope.httpCalls).toBe(2)
    expect(scope.httpMs).toBe(40)
    expect(scope.httpMaxMs).toBe(30)
    expect(scope.txCalls).toBe(1)
  })

  it("records a call that throws and rethrows it", async () => {
    const scope = newDbTimingScope()
    await expect(
      runWithDbTiming(scope, () => timed("http", async () => Promise.reject(new Error("boom"))))
    ).rejects.toThrow("boom")
    expect(scope.httpCalls).toBe(1)
  })

  it("extracts only the region from a Neon host, never credentials", () => {
    expect(neonRegionOf("postgres://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/db")).toBe("eu-central-1")
    expect(neonRegionOf("postgres://u:p@db.localtest.me:5432/x")).toBeNull()
    expect(neonRegionOf(undefined)).toBeNull()
  })
})
