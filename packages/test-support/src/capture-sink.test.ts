import { describe, expect, it } from "vitest"
import { createCaptureSink } from "./capture-sink.js"

describe("createCaptureSink", () => {
  it("returns the latest OTP for an identifier, case-insensitively", () => {
    const sink = createCaptureSink()
    sink.record({ kind: "otp", at: "t1", to: "User@Example.com", code: "111111" })
    sink.record({ kind: "otp", at: "t2", to: "user@example.com", code: "222222" })
    sink.record({ kind: "otp", at: "t3", to: "other@example.com", code: "333333" })
    expect(sink.lastOtp(" user@example.com ")).toBe("222222")
    expect(sink.all()).toHaveLength(3)
  })

  it("throws with what was captured when no OTP matches", () => {
    const sink = createCaptureSink()
    sink.record({ kind: "security-notice", at: "t1", to: "a@example.com" })
    expect(() => sink.lastOtp("b@example.com")).toThrow(
      /Captured so far: security-notice→a@example.com/,
    )
  })

  it("parses the invitation token out of the link", () => {
    const sink = createCaptureSink()
    sink.record({
      kind: "invitation",
      at: "t1",
      to: "invitee@example.com",
      link: "https://app.example.com/invite?token=abc123",
    })
    expect(sink.lastInvitation("invitee@example.com")).toEqual({
      link: "https://app.example.com/invite?token=abc123",
      token: "abc123",
    })
  })

  it("clear empties the sink", () => {
    const sink = createCaptureSink()
    sink.record({ kind: "otp", at: "t1", to: "a@example.com", code: "123456" })
    sink.clear()
    expect(sink.all()).toHaveLength(0)
    expect(() => sink.lastOtp("a@example.com")).toThrow(/nothing/)
  })
})
