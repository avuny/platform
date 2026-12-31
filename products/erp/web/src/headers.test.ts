import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Deploy-surface headers guard (frontend-standards §3.10, #324).
// public/_headers is copied verbatim into dist by vite and read by
// the assets layer; nothing else checks it, so a stale CSP hash would
// only surface as a blocked pre-paint script in production.
const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("public/_headers", () => {
  it("pins the inline pre-paint script by its exact sha256 hash", () => {
    const inline = /<script>([\s\S]*?)<\/script>/.exec(indexHtml);
    expect(inline).not.toBeNull();
    const hash = createHash("sha256").update(inline?.[1] ?? "").digest("base64");
    expect(headers).toContain(`script-src 'self' 'sha256-${hash}'`);
  });

  it("keeps scripts free of unsafe-inline/eval and frames denied", () => {
    const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(headers).toContain("X-Frame-Options: DENY");
    expect(headers).toContain("X-Content-Type-Options: nosniff");
  });

  it("caches hashed assets immutably and index.html not at all", () => {
    expect(headers).toMatch(
      /\/assets\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/,
    );
    expect(headers).toMatch(/\/index\.html\n {2}Cache-Control: no-cache/);
  });
});
