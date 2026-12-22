import { describe, expect, it } from "vitest"

import {
  resultToErrorResponse,
  resultToSuccessResponse,
} from "./response.js"


describe("resultToErrorResponse", () => {
  const errorMap = {
    NOT_FOUND: {
      statusCode: 404,
      responseMessage: "Product not found",
    },
    CONFLICT: {
      statusCode: 409,
      responseMessage: "Product already exists",
    },
  }

  it("returns the mapped domain error response", () => {
    expect(resultToErrorResponse("NOT_FOUND", errorMap)).toEqual({
      status: 404,
      body: {
        success: false,
        code: "NOT_FOUND",
        message: "Product not found",
        type: "domain",
      },
    })
  })

  it("returns the correct response for different error codes", () => {
    expect(resultToErrorResponse("CONFLICT", errorMap)).toEqual({
      status: 409,
      body: {
        success: false,
        code: "CONFLICT",
        message: "Product already exists",
        type: "domain",
      },
    })
  })
})

describe("resultToSuccessResponse", () => {
  it("returns a successful response", () => {
    expect(resultToSuccessResponse({ id: "123" }, 200)).toEqual({
      status: 200,
      body: {
        success: true,
        data: { id: "123" },
      },
    })
  })

  it("supports custom success status codes", () => {
    expect(resultToSuccessResponse({ id: "123" }, 201)).toEqual({
      status: 201,
      body: {
        success: true,
        data: { id: "123" },
      },
    })
  })

  it("preserves the exact data reference", () => {
    const data = {
      id: "123",
      name: "Product",
    }

    const response = resultToSuccessResponse(data, 200)

    expect(response.body.data).toBe(data)
  })
})
