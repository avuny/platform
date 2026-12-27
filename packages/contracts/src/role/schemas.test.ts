import { describe, expect, it } from "vitest"
import { PermissionStatementListSchema, PermissionStatementSchema } from "./schemas.js"

describe("statement schemas (D11, E5-E7)", () => {
  it("defaults effect allow and resourceId *", () => {
    expect(PermissionStatementSchema.parse({ resource: "role", action: "create" }))
      .toEqual({ effect: "allow", resource: "role", action: "create", resourceId: "*" })
    expect(PermissionStatementSchema.parse({ effect: "deny", resource: "role", action: "create" }).effect).toBe("deny")
    expect(PermissionStatementSchema.safeParse({ effect: "maybe", resource: "role", action: "create" }).success).toBe(false)
  })
  it("resourceId trim/min/max at schema layer", () => {
    for (const resourceId of ["", "   ", "a".repeat(129)])
      expect(PermissionStatementSchema.safeParse({ resource: "mode", action: "access", resourceId }).success).toBe(false)
    expect(PermissionStatementSchema.parse({ resource: "mode", action: "access", resourceId: " pos " }).resourceId).toBe("pos")
  })
  it("list min 1, max 200 proposed-only constant", () => {
    const one = { resource: "role", action: "create" }
    expect(PermissionStatementListSchema.safeParse([]).success).toBe(false)
    expect(PermissionStatementListSchema.safeParse(Array.from({ length: 200 }, () => one)).success).toBe(true)
    expect(PermissionStatementListSchema.safeParse(Array.from({ length: 201 }, () => one)).success).toBe(false)
  })
})
