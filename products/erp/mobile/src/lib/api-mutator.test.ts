import { afterEach, describe, expect, it, vi } from "vitest";
import { signIn } from "../api/index";

// session.ts (via api-mutator) imports expo-secure-store, whose
// native entry pulls react-native; the transport needs no storage.
vi.mock("expo-secure-store", () => ({
  setItemAsync: vi.fn(async () => undefined),
  getItemAsync: vi.fn(async () => null),
  deleteItemAsync: vi.fn(async () => undefined),
}));

// Transport proof for gate F1 (PR #179): the REAL generated signIn
// request through the host customInstance, with only fetch faked.
// The adapter suite (sign-in.test.ts) mocks the generated client,
// so it cannot see the wire headers; without
// `x-client-platform: mobile` the server classifies the request as
// web and strips refreshToken from the JSON body.
describe("mobile transport (generated signIn on the wire)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends x-client-platform: mobile on the generated sign-in request", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            accessToken: "access-1",
            refreshToken: "refresh-1",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchImpl);

    await signIn({ identifier: "you@company.com", password: "long-enough" });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain("/auth/sign-in");
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("x-client-platform")).toBe("mobile");
    expect(headers.get("content-type")).toBe("application/json");
  });
});
