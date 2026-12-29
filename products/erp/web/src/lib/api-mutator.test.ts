import { describe, expect, it, vi } from "vitest";
import { customInstance } from "./api-mutator.js";
import { setAccessToken } from "./session.js";

// Host-wiring mutation proof (gate 8203568742): removing
// requireSessionForWrites from api-mutator.ts turns this red —
// the tokenless write would reach fetch.
describe("erp web host mutator wiring", () => {
  it("tokenless writes never reach fetch", async () => {
    setAccessToken(null);
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchImpl);
    await expect(
      customInstance({ url: "/things", method: "POST", data: { x: 1 } }),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    expect(fetchImpl).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
