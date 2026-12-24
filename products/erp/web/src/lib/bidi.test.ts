import { describe, expect, it } from "vitest";
import { isolateLtr } from "./bidi.js";

describe("isolateLtr", () => {
  it("wraps the value in LRI/PDI bidi isolates", () => {
    expect(isolateLtr("you@company.com")).toBe(
      "\u2066you@company.com\u2069",
    );
  });
});
