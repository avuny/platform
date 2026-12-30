import { describe, expect, it } from "vitest";

import worker, { isApiPath, stripApiPrefix, type WebWorkerEnv } from "./worker";

const recordingEnv = (): { env: WebWorkerEnv; seen: string[] } => {
  const seen: string[] = [];
  const record =
    (label: string) =>
    (request: Request): Promise<Response> => {
      seen.push(`${label} ${request.method} ${new URL(request.url).pathname}`);
      return Promise.resolve(new Response(label));
    };
  return { env: { API: { fetch: record("api") }, ASSETS: { fetch: record("assets") } }, seen };
};

describe("isApiPath", () => {
  it("matches /api and paths under it, nothing else", () => {
    expect(isApiPath("/api")).toBe(true);
    expect(isApiPath("/api/auth/me")).toBe(true);
    expect(isApiPath("/apix")).toBe(false);
    expect(isApiPath("/dashboard")).toBe(false);
  });
});

describe("stripApiPrefix", () => {
  it("maps browser /api paths to the erp/api root shape", () => {
    expect(stripApiPrefix("/api")).toBe("/");
    expect(stripApiPrefix("/api/auth/sign-in")).toBe("/auth/sign-in");
  });
});

describe("worker fetch", () => {
  it("forwards /api/* to the API binding with the prefix stripped", async () => {
    const { env, seen } = recordingEnv();
    const response = await worker.fetch(
      new Request("https://erp.example/api/auth/me?probe=1"),
      env,
    );
    expect(await response.text()).toBe("api");
    expect(seen).toEqual(["api GET /auth/me"]);
  });

  it("hands non-API paths to the assets binding untouched", async () => {
    const { env, seen } = recordingEnv();
    const response = await worker.fetch(new Request("https://erp.example/dashboard"), env);
    expect(await response.text()).toBe("assets");
    expect(seen).toEqual(["assets GET /dashboard"]);
  });
});
