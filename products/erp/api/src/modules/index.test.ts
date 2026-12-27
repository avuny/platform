import { describe, expect, it } from "vitest";
import { assertNoMountOverrides, moduleMounts } from "./index.js";

// Mount-override guard (issue #174): a second module mounted under
// an existing name would silently override routes; refuse it.
describe("module mount registry", () => {
  it("registered mounts are unique kebab-case names", () => {
    expect(() => assertNoMountOverrides(moduleMounts)).not.toThrow();
    expect(moduleMounts.map((m) => m.name)).toContain("auth");
  });

  it("refuses a duplicate mount name", () => {
    expect(() =>
      assertNoMountOverrides([{ name: "auth" }, { name: "auth" }]),
    ).toThrow(/duplicate module mount/);
  });

  it("refuses a non-kebab mount name", () => {
    expect(() => assertNoMountOverrides([{ name: "authModule" }])).toThrow(
      /not kebab-case/,
    );
  });
});
