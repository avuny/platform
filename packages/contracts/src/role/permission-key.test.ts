import { describe, expect, it } from "vitest"
import { formatPermissionKey, parsePermissionKey } from "./permission-key.js"
import { validateStatements } from "./validator.js"
import { BOOKS_CATALOGUE_FIXTURE } from "./books-catalogue.fixture.js"

describe("parsePermissionKey (books grammar action:resource)", () => {
  it("A1 reversed role:create parses then fails pairing as unknown_resource", () => {
    const p = parsePermissionKey("role:create")
    expect(p).toEqual({ action: "role", resource: "create" })
    expect(validateStatements(BOOKS_CATALOGUE_FIXTURE, [p])).toMatchObject([
      { index: 0, reason: "unknown_resource", code: "UNKNOWN_RESOURCE", messageKey: "rbac:errors.UNKNOWN_RESOURCE" },
    ])
  })
  it("A2/A3 reversed forms fail", () => {
    expect(() => parsePermissionKey("organization-user:update")).toThrow()
    const p = parsePermissionKey("mode:access")
    expect(validateStatements(BOOKS_CATALOGUE_FIXTURE, [p])[0]?.reason).toBe("unknown_resource")
  })
  it("B malformed keys throw, never silently deny", () => {
    for (const k of ["create","create:role:extra",":role","create:",":","","Create:role","create:Role","CREATE:ROLE","*:role","create:*","*:*","1create:role","create:1role","_create:role","create:role!","create :role","create: role"])
      expect(() => parsePermissionKey(k), k).toThrow()
  })
  it("B7/B8/B9 pinned books spellings", () => {
    expect(parsePermissionKey("update:organization-user")).toEqual({ action: "update", resource: "organization_user" })
    expect(parsePermissionKey("update:organization_user")).toEqual({ action: "update", resource: "organization_user" })
    expect(parsePermissionKey("update:organization-").resource).toBe("organization_")
    expect(parsePermissionKey("update:organization--user").resource).toBe("organization__user")
  })
  it("fixture keys round-trip parse -> statement -> validate clean", () => {
    for (const e of BOOKS_CATALOGUE_FIXTURE)
      for (const a of e.actions) {
        const key = formatPermissionKey(a, e.resource)
        const p = parsePermissionKey(key)
        expect(p).toEqual({ action: a, resource: e.resource })
        expect(validateStatements(BOOKS_CATALOGUE_FIXTURE, [p])).toEqual([])
      }
  })
})
