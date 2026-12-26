// Pins for the persisted-tier environment (issue #83): the API
// webServer wait must target /health (the app 404s at /), and the
// local-origin guard must refuse a non-local API. CI cannot run the
// gated persisted tier yet; these run ungated.
import { describe, expect, it, vi } from "vitest";

async function loadEnv(origin?: string) {
  if (origin === undefined) {
    delete process.env.ERP_API_ORIGIN;
  } else {
    process.env.ERP_API_ORIGIN = origin;
  }
  vi.resetModules();
  return import("./env.js");
}

describe("persisted e2e env", () => {
  it("waits on /health, not the bare origin", async () => {
    const env = await loadEnv();
    expect(env.apiHealthUrl).toBe("http://localhost:4100/health");
  });

  it("derives the health URL from ERP_API_ORIGIN, trailing slash trimmed", async () => {
    const env = await loadEnv("http://127.0.0.1:4100/");
    expect(env.apiHealthUrl).toBe("http://127.0.0.1:4100/health");
    delete process.env.ERP_API_ORIGIN;
  });

  it("refuses a non-local API origin and accepts local ones", async () => {
    const env = await loadEnv();
    expect(() => env.assertLocalApi("http://localhost:4100")).not.toThrow();
    expect(() => env.assertLocalApi("http://127.0.0.1:4100")).not.toThrow();
    expect(() => env.assertLocalApi("https://api.example.com")).toThrow(
      /non-local API origin/,
    );
  });

  it("refuses a non-local web base URL and accepts local ones", async () => {
    const env = await loadEnv();
    expect(() => env.assertLocalWeb("http://localhost:4173")).not.toThrow();
    expect(() => env.assertLocalWeb("http://127.0.0.1:4173")).not.toThrow();
    expect(() => env.assertLocalWeb("http://[::1]:4173")).not.toThrow();
    expect(() => env.assertLocalWeb("https://erp.example.com")).toThrow(
      /non-local web base URL/,
    );
  });
});
