// Source guard (#304, external pass 8150116713 P2-1, gate 8150021979 P2,
// external pass 8150584881 P2): the behavioural test covers two of the ten
// audit call sites, so it would stay green if an eleventh route arrived
// reading the raw header, or if one of the other eight had been missed. That
// is exactly how #304 happened: requestLogger validated the id, the header
// was replaced, and every call site kept reading the header. This guard is
// what makes the fix permanent.
//
// Two properties make it a guard rather than decoration. The needle is
// assembled from parts, so this file cannot match itself - a guard that has
// to exempt its own path has a hole in it. And the match is case-insensitive:
// HTTP header names are case-insensitive, `X-Request-ID` is how most clients
// and proxies spell it, and a guard that only knew the lower-case spelling
// would guard the spelling that happened to be typed first.
//
// Tests are out of scope on purpose - a test must send the client header to
// prove what the route does with it; the guard is about shipped source.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RAW_HEADER = ["x", "request", "id"].join("-");

const packageRoot = join(__dirname, "..", "..");
const sourceRoot = join(packageRoot, "src");

export interface RawHeaderHit {
  readonly line: number;
  readonly text: string;
}

/** Lines of `source` that read the raw request-id header, in any spelling. */
export function rawHeaderReadsIn(source: string): RawHeaderHit[] {
  const hits: RawHeaderHit[] = [];
  source.split("\n").forEach((text, index) => {
    if (text.toLowerCase().includes(RAW_HEADER)) hits.push({ line: index + 1, text: text.trim() });
  });
  return hits;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (entry.name.endsWith(".ts")) out.push(path);
  }
  return out.sort();
}

const allFiles = sourceFiles(sourceRoot);
const shipped = allFiles.filter((f) => !/\.(test|spec)\.ts$/.test(f));
const routeFiles = shipped.filter((f) => f.endsWith(".route.ts"));

describe("no auth route reads the raw request-id header (#304)", () => {
  it("catches every spelling of the header, not just the lower-case one", () => {
    // The end-to-end scan below only ever sees what is in the tree today. This
    // case pins the matcher itself: `X-Request-ID` is the spelling a client or
    // proxy actually sends, and it must fail the same as the lower-case form.
    for (const spelling of ["x-request-id", "X-Request-ID", "X-REQUEST-ID", "x-Request-Id"]) {
      const hits = rawHeaderReadsIn(`    requestId: c.req.header("${spelling}") ?? null,`);
      expect(hits, spelling).toHaveLength(1);
      expect(hits[0]?.line, spelling).toBe(1);
    }
    expect(rawHeaderReadsIn("    requestId: c.var.requestId ?? null,")).toEqual([]);
  });

  it("scans the shipped source, not an empty list", () => {
    // A walk that silently found nothing would make the checks below pass
    // for the wrong reason - the same defect as a guard that cannot fire.
    expect(shipped.length).toBeGreaterThan(20);
    expect(routeFiles.length).toBeGreaterThanOrEqual(9);
    const names = shipped.map((f) => relative(sourceRoot, f));
    for (const route of [
      "sign-in", "sign-up", "verify-otp", "refresh", "send-otp",
      "sign-out", "sign-out-all", "change-password", "revoke-session",
    ]) {
      expect(names, route).toContain(join("hono-routes", `${route}.route.ts`));
    }
  });

  it("finds no raw header read in shipped source", () => {
    const hits: string[] = [];
    for (const file of shipped) {
      for (const hit of rawHeaderReadsIn(readFileSync(file, "utf8"))) {
        hits.push(`${relative(packageRoot, file)}:${hit.line}: ${hit.text}`);
      }
    }
    // The audit id is c.var.requestId, published by requestLogger after it
    // validates the client value. No shipped file needs the header name.
    expect(hits, `raw request-id header read:\n${hits.join("\n")}`).toEqual([]);
  });

  it("routes that carry a request id take it from c.var", () => {
    // Catches the eleventh call site in the other direction: a route that
    // plumbs a request id from somewhere other than the validated one.
    const wrong: string[] = [];
    for (const file of routeFiles) {
      const text = readFileSync(file, "utf8");
      if (text.includes("requestId") && !text.includes("c.var.requestId")) {
        wrong.push(relative(packageRoot, file));
      }
    }
    expect(wrong, `route carries a request id from elsewhere:\n${wrong.join("\n")}`).toEqual([]);
  });
});
