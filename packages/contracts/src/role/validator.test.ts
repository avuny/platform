import { describe, expect, it } from "vitest"
import { validateStatements } from "./validator.js"
import { BOOKS_CATALOGUE_FIXTURE as CAT } from "./books-catalogue.fixture.js"
const v = (s: Parameters<typeof validateStatements>[1], o?: Parameters<typeof validateStatements>[2]) =>
  validateStatements(CAT, s, o)
const reasons = (s: Parameters<typeof validateStatements>[1], o?: Parameters<typeof validateStatements>[2]) =>
  v(s, o).map((p) => [p.index, p.reason, p.code, p.messageKey])

describe("validator pairing and check order (A4/A5, C)", () => {
  it("reversal bypassing parse and cross-resource action", () => {
    expect(reasons([{ resource: "create", action: "role" }])).toEqual([[0,"unknown_resource","UNKNOWN_RESOURCE","rbac:errors.UNKNOWN_RESOURCE"]])
    expect(reasons([{ resource: "role", action: "access" }])[0]?.[1]).toBe("unknown_action")
  })
  it("C1-C10", () => {
    expect(v([{ resource: "nope", action: "create" }])[0]?.reason).toBe("unknown_resource")
    expect(v([{ resource: "nope", action: "*" }])[0]?.reason).toBe("unknown_resource")
    expect(v([{ resource: "nope", action: "also_nope" }])).toHaveLength(1)
    expect(v([{ resource: "role", action: "nope" }])[0]?.reason).toBe("unknown_action")
    expect(v([{ resource: "role", action: "*" }])).toEqual([])
    expect(v([{ resource: "*", action: "create" }])).toEqual([])
    expect(v([{ resource: "*", action: "nope" }])[0]?.reason).toBe("unknown_action")
    expect(v([{ resource: "*", action: "*" }])).toEqual([])
    expect(v([{ resource: "organization-user", action: "update" }])[0]?.reason).toBe("unknown_resource")
    expect(v([{ resource: "Role", action: "create" }])[0]?.reason).toBe("unknown_resource")
    expect(v([{ resource: "role", action: "Create" }])[0]?.reason).toBe("unknown_action")
  })
})
describe("scopable resourceId (D)", () => {
  const mode = (resourceId: string, action = "access") => [{ resource: "mode", action, resourceId }]
  it("D1-D5", () => {
    expect(v([{ resource: "role", action: "create", resourceId: "abc" }])[0]?.reason).toBe("resource_id_not_allowed")
    expect(v([{ resource: "*", action: "create", resourceId: "abc" }])[0]?.reason).toBe("resource_id_not_allowed")
    expect(v(mode("*"))).toEqual([])
    expect(v(mode("pos"))).toEqual([])
    expect(v(mode("POS!"))[0]?.reason).toBe("unknown_resource_id")
  })
  it("D6/D7 injected known-ids override shape, membership alone decides", () => {
    expect(v(mode("POS!"), { knownResourceIds: { mode: new Set(["POS!"]) } })).toEqual([])
    expect(v(mode("pos"), { knownResourceIds: { mode: new Set(["retail"]) } })[0]?.reason).toBe("unknown_resource_id")
  })
  it("D8 entry idPattern governs both ways; D9 boundary; D10 order", () => {
    const cat = [{ resource: "mode", actions: ["access"], scopable: true, idPattern: /^POS-[0-9]+$/ }]
    expect(validateStatements(cat, mode("pos"))[0]?.reason).toBe("unknown_resource_id")
    expect(validateStatements(cat, mode("POS-1"))).toEqual([])
    expect(v(mode("a".repeat(64)))).toEqual([])
    expect(v(mode("a".repeat(65)))[0]?.reason).toBe("unknown_resource_id")
    expect(v(mode("POS!", "nope"))).toMatchObject([{ reason: "unknown_action" }])
  })
})
describe("all-problems, duplicates, limits (E)", () => {
  it("E1-E5", () => {
    const valid = { resource: "role", action: "create" }
    expect(v([valid, { resource: "nope", action: "create" }, valid, { resource: "role", action: "nope" }]).map((p) => p.index)).toEqual([1, 3])
    expect(v([{ resource: "nope", action: "also_nope" }])).toHaveLength(1)
    expect(v([valid, valid])).toEqual([])
    expect(v([{ resource: "nope", action: "create" }, { resource: "nope", action: "create" }]).map((p) => p.index)).toEqual([0, 1])
    expect(v([])).toEqual([])
  })
  it("E6 validator imposes no cap; deny validated identically", () => {
    expect(v(Array.from({ length: 201 }, () => ({ resource: "role", action: "create" })))).toEqual([])
    expect(v([{ effect: "deny", resource: "nope", action: "create" }])[0]?.reason).toBe("unknown_resource")
  })
  it("F7 empty catalogue edge", () => {
    expect(validateStatements([], [{ resource: "role", action: "create" }])[0]?.reason).toBe("unknown_resource")
    expect(validateStatements([], [{ resource: "*", action: "*" }])).toEqual([])
  })
})
