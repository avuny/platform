import { describe, expect, it } from "vitest"
import {
  evaluatePermission,
  evaluatePermissionKey,
  type PermissionEvaluatorStatement,
} from "./evaluator.js"
import type { PermissionStatementInput } from "./validator.js"

const allow = (
  resource: string,
  action: string,
  resourceId?: string
): PermissionStatementInput => ({ effect: "allow", resource, action, resourceId })
const deny = (
  resource: string,
  action: string,
  resourceId?: string
): PermissionStatementInput => ({ effect: "deny", resource, action, resourceId })

describe("evaluatePermission (books evaluator characterisation)", () => {
  it("empty statement set denies everything", () => {
    expect(evaluatePermission([], { resource: "role", action: "create" })).toBe(false)
    expect(evaluatePermission([], { resource: "role", action: "create", resourceId: "r1" })).toBe(
      false
    )
  })

  it("no match = deny; exact allow matches only its resource/action", () => {
    const statements = [allow("role", "create")]
    expect(evaluatePermission(statements, { resource: "role", action: "create" })).toBe(true)
    expect(evaluatePermission(statements, { resource: "role", action: "delete" })).toBe(false)
    expect(evaluatePermission(statements, { resource: "mode", action: "create" })).toBe(false)
  })

  it("effect defaults to allow when absent", () => {
    expect(
      evaluatePermission([{ resource: "role", action: "create" }], {
        resource: "role",
        action: "create",
      })
    ).toBe(true)
  })

  it("wildcards: * resource and * action each match any", () => {
    expect(
      evaluatePermission([allow("*", "create")], { resource: "role", action: "create" })
    ).toBe(true)
    expect(evaluatePermission([allow("role", "*")], { resource: "role", action: "delete" })).toBe(
      true
    )
    expect(evaluatePermission([allow("*", "*")], { resource: "mode", action: "access" })).toBe(
      true
    )
    expect(
      evaluatePermission([allow("*", "create")], { resource: "role", action: "delete" })
    ).toBe(false)
  })

  it("deny wins over allow at any specificity (administrator shape)", () => {
    const administrator = [allow("*", "*"), deny("organization", "delete")]
    expect(
      evaluatePermission(administrator, { resource: "organization", action: "delete" })
    ).toBe(false)
    expect(
      evaluatePermission(administrator, { resource: "organization", action: "update" })
    ).toBe(true)
    // General deny also beats a specific allow, in either statement order.
    const generalDeny = [allow("role", "delete"), deny("*", "delete")]
    expect(evaluatePermission(generalDeny, { resource: "role", action: "delete" })).toBe(false)
    expect(
      evaluatePermission([...generalDeny].reverse(), { resource: "role", action: "delete" })
    ).toBe(false)
  })

  it("resource-id: record-scoped statement matches only that record", () => {
    const statements = [allow("warehouse", "update", "wh-1")]
    expect(
      evaluatePermission(statements, {
        resource: "warehouse",
        action: "update",
        resourceId: "wh-1",
      })
    ).toBe(true)
    expect(
      evaluatePermission(statements, {
        resource: "warehouse",
        action: "update",
        resourceId: "wh-2",
      })
    ).toBe(false)
  })

  it("resource-id: collection check satisfied only by * resourceId", () => {
    expect(
      evaluatePermission([allow("warehouse", "update", "wh-1")], {
        resource: "warehouse",
        action: "update",
      })
    ).toBe(false)
    expect(
      evaluatePermission([allow("warehouse", "update", "*")], {
        resource: "warehouse",
        action: "update",
      })
    ).toBe(true)
    // Absent resourceId on the statement is the * default.
    expect(
      evaluatePermission([allow("warehouse", "update")], {
        resource: "warehouse",
        action: "update",
      })
    ).toBe(true)
    expect(
      evaluatePermission([allow("warehouse", "update")], {
        resource: "warehouse",
        action: "update",
        resourceId: "wh-9",
      })
    ).toBe(true)
  })

  it("resource-id deny blocks only its record; * deny blocks the collection", () => {
    const statements = [allow("warehouse", "update"), deny("warehouse", "update", "wh-1")]
    expect(
      evaluatePermission(statements, {
        resource: "warehouse",
        action: "update",
        resourceId: "wh-1",
      })
    ).toBe(false)
    expect(
      evaluatePermission(statements, {
        resource: "warehouse",
        action: "update",
        resourceId: "wh-2",
      })
    ).toBe(true)
    expect(evaluatePermission(statements, { resource: "warehouse", action: "update" })).toBe(true)
    const collectionDeny = [allow("warehouse", "update"), deny("warehouse", "update", "*")]
    expect(evaluatePermission(collectionDeny, { resource: "warehouse", action: "update" })).toBe(
      false
    )
  })
  it("unrecognised effect fails closed, never allows (gate finding 1)", () => {
    const garbage = (effect: string): PermissionEvaluatorStatement =>
      ({ effect, resource: "role", action: "create" }) as PermissionEvaluatorStatement
    for (const effect of ["DENY", "denied", "Allow", ""])
      expect(evaluatePermission([garbage(effect)], { resource: "role", action: "create" })).toBe(
        false
      )
    // A matching garbage-effect statement denies even beside a valid allow,
    // in either order.
    const mixed = [allow("role", "create"), garbage("DENY")]
    expect(evaluatePermission(mixed, { resource: "role", action: "create" })).toBe(false)
    expect(evaluatePermission([...mixed].reverse(), { resource: "role", action: "create" })).toBe(
      false
    )
  })

  it("empty-string resourceId is not a record id (gate finding 2)", () => {
    // Statement scoped to "" matches nothing — not the collection, not a
    // check scoped to "".
    expect(evaluatePermission([allow("warehouse", "update", "")], {
      resource: "warehouse",
      action: "update",
    })).toBe(false)
    expect(
      evaluatePermission([allow("warehouse", "update", "")], {
        resource: "warehouse",
        action: "update",
        resourceId: "",
      })
    ).toBe(false)
    // Check scoped to "" is a collection check: only a * statement satisfies.
    expect(
      evaluatePermission([allow("warehouse", "update")], {
        resource: "warehouse",
        action: "update",
        resourceId: "",
      })
    ).toBe(true)
    expect(
      evaluatePermission([allow("warehouse", "update", "wh-1")], {
        resource: "warehouse",
        action: "update",
        resourceId: "",
      })
    ).toBe(false)
  })

  it("deny on a different resource or action does not deny (gate finding 3)", () => {
    const statements = [allow("role", "delete"), deny("mode", "delete"), deny("role", "create")]
    expect(evaluatePermission(statements, { resource: "role", action: "delete" })).toBe(true)
  })
})

describe("evaluatePermissionKey", () => {
  it("parses action:resource (kebab resource -> snake) then evaluates", () => {
    const statements = [allow("organization_user", "update")]
    expect(evaluatePermissionKey(statements, "update:organization-user")).toBe(true)
    expect(evaluatePermissionKey(statements, "delete:organization-user")).toBe(false)
    expect(evaluatePermissionKey([], "update:organization-user")).toBe(false)
  })

  it("malformed keys throw, never silently deny", () => {
    for (const key of ["create", "create:role:extra", "*:role", "create:*", "Create:role", ""])
      expect(() => evaluatePermissionKey([allow("*", "*")], key), key).toThrow()
  })
})
