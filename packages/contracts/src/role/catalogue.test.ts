import { describe, expect, it } from "vitest"
import { validateCatalogue } from "./catalogue.js"
import { BOOKS_CATALOGUE_FIXTURE } from "./books-catalogue.fixture.js"

describe("catalogue self-validation (F)", () => {
  it("books fixture validates clean", () => {
    expect(validateCatalogue(BOOKS_CATALOGUE_FIXTURE)).toEqual([])
  })
  it("F1-F5 problems carry code + message key", () => {
    expect(validateCatalogue([{ resource: "role", actions: ["create"] }, { resource: "role", actions: ["read"] }]))
      .toMatchObject([{ index: 1, reason: "duplicate_resource", code: "CATALOGUE_DUPLICATE_RESOURCE", messageKey: "rbac:errors.CATALOGUE_DUPLICATE_RESOURCE" }])
    expect(validateCatalogue([{ resource: "role", actions: ["create", "create"] }])[0]?.reason).toBe("duplicate_action")
    expect(validateCatalogue([{ resource: "role", actions: [] }])[0]?.reason).toBe("empty_actions")
    expect(validateCatalogue([{ resource: "mode", actions: [], scopable: true }])[0]?.reason).toBe("empty_actions")
    for (const bad of [{ resource: "Role", actions: ["create"] }, { resource: "organization-user", actions: ["create"] }, { resource: "1role", actions: ["create"] }, { resource: "*", actions: ["create"] }, { resource: "role", actions: ["Create"] }])
      expect(validateCatalogue([bad]).some((p) => p.reason === "invalid_token")).toBe(true)
  })
  it("F6 same action on two resources is valid", () => {
    expect(validateCatalogue([{ resource: "role", actions: ["create"] }, { resource: "mode", actions: ["create"] }])).toEqual([])
  })
})
