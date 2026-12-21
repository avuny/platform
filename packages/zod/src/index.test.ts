// Characterisation tests for the behaviour migrated from
// avuny/books packages/zod (which had no tests). Expected messages
// were probed against the books implementation before migration.
import { describe, expect, it } from "vitest";
import { installZodLocaleResolver, setZodLocale, z, zodLocales } from "./index.js";

const schema = z.object({ name: z.string(), age: z.number().int().min(0) });
const messages = () =>
  schema
    .safeParse({ name: 42, age: -1 })
    .error?.issues.map((issue) => issue.message);

const EN = [
  "Invalid input: expected string, received number",
  "Too small: expected number to be >=0",
];
const AR = [
  "مدخلات غير مقبولة: يفترض إدخال string، ولكن تم إدخال number",
  "أصغر من اللازم: يفترض لـ number أن يكون >= 0",
];

describe("@avuny/zod", () => {
  it("re-exports z with the OpenAPI extension", () => {
    expect(typeof z.string().openapi).toBe("function");
    expect(schema.safeParse({ name: "a", age: 3 }).success).toBe(true);
  });

  it("supports exactly en and ar", () => {
    expect(zodLocales).toEqual(["en", "ar"]);
  });

  it("setZodLocale switches validation messages en <-> ar", () => {
    setZodLocale("en");
    expect(messages()).toEqual(EN);
    setZodLocale("ar");
    expect(messages()).toEqual(AR);
    setZodLocale("en");
    expect(messages()).toEqual(EN);
  });

  it("installZodLocaleResolver resolves the locale per issue format", () => {
    let current: "en" | "ar" = "en";
    installZodLocaleResolver(() => current);
    expect(messages()).toEqual(EN);
    current = "ar";
    expect(messages()).toEqual(AR);
    current = "en";
    expect(messages()).toEqual(EN);
  });
});
