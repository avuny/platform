import { describe, expect, it } from "vitest";

import { z } from "@avuny/zod";

import {
  createDomainErrorResponseSchema,
  createResponseSchema,
  globalErrorResponses,
  requestContextSchema,
  ServerErrorSchema,
} from "./index.js";
import { decodeCursor, encodeCursor, toCursorPage } from "./pagination/cursor.js";
import { fail, ok } from "./result/result.js";

// Characterisation of books packages/utils behaviour for used surface
// that had no tests in books (response.test.ts ported, trimmed to
// used functions). Unused exports abandoned per migration rules.
describe("result", () => {
  it("ok/fail literal shapes", () => {
    expect(ok({ data: 1 })).toEqual({ success: true, data: 1, msg: undefined, meta: undefined });
    expect(fail({ error: "X", msg: "m" })).toEqual({ success: false, error: "X", msg: "m", meta: undefined });
  });
});

describe("cursor", () => {
  const schema = z.object({ id: z.string() });
  it("round-trips", () => {
    expect(decodeCursor(encodeCursor({ id: "a" }), schema)).toEqual({ id: "a" });
  });
  it("malformed/missing/stale -> null", () => {
    expect(decodeCursor(undefined, schema)).toBeNull();
    expect(decodeCursor("!!!not-base64-json", schema)).toBeNull();
    expect(decodeCursor(encodeCursor({ id: 1 }), schema)).toBeNull();
  });
  it("toCursorPage limit+1 behaviour", () => {
    const rows = [{ id: "1" }, { id: "2" }, { id: "3" }];
    const page = toCursorPage(rows, 2, (r) => ({ id: r.id }));
    expect(page.items).toEqual([{ id: "1" }, { id: "2" }]);
    expect(decodeCursor(page.nextCursor ?? undefined, schema)).toEqual({ id: "2" });
    expect(toCursorPage(rows.slice(0, 2), 2, (r) => r).nextCursor).toBeNull();
    expect(toCursorPage([], 2, (r: { id: string }) => r)).toEqual({ items: [], nextCursor: null });
  });
});

describe("schemas", () => {
  it("response/domain-error/server-error/request-context shapes", () => {
    expect(createResponseSchema(z.string()).parse({ data: "x", success: true })).toEqual({ data: "x", success: true });
    expect(createDomainErrorResponseSchema(["NOT_FOUND"]).parse({
      type: "domain", success: false, code: "NOT_FOUND", message: "m",
    }).code).toBe("NOT_FOUND");
    expect(ServerErrorSchema.parse({ success: false, type: "server", code: "SERVER_ERROR", message: "m" }).code).toBe("SERVER_ERROR");
    expect(globalErrorResponses[500].description).toBe("Internal server error");
    expect(requestContextSchema.parse({
      userId: "u", requestId: "r", lang: "en", organizationId: "o",
    }).lang).toBe("en");
  });
});
