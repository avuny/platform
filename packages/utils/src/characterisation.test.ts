import { describe, expect, it } from "vitest";

import { z } from "@avuny/zod";

import { refreshTokenCookieOpts } from "./auth/refresh-token-cookie.js";
import { getEnum } from "./enum/getEnum.js";
import { defineErrorMapping } from "./errors/defineErrorMapping.js";
import { ModuleErrorCode } from "./errors/module.errors.js";
import { ModuleErrorResponseMap } from "./errors/module.errors.map.js";
import { decodeCursor, encodeCursor, toCursorPage } from "./pagination/cursor.js";
import { fail, ok } from "./result/result.js";
import {
  AuthorizationHeaderSchema,
  createPaginatedResponseSchema,
  createResponseSchema,
  findManyQuerySchema,
  ServerErrorSchema,
} from "./index.js";
import { mapSortingToRepo } from "./sorting/map-sorting-state.js";

// Characterisation of books packages/utils behaviour for surface that
// had no tests in books (response.test.ts is ported verbatim).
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

describe("getEnum / sorting", () => {
  it("getEnum freezes key->key", () => {
    const e = getEnum({ A: "a", B: "b" });
    expect(e).toEqual({ A: "A", B: "B" });
    expect(Object.isFrozen(e)).toBe(true);
  });
  it("mapSortingToRepo allowed/disallowed", () => {
    expect(mapSortingToRepo({ id: "name", desc: true }, ["name", "age"])).toEqual({ name: "desc" });
    expect(mapSortingToRepo({ id: "name", desc: false }, ["name"])).toEqual({ name: "asc" });
    expect(mapSortingToRepo({ id: "evil" as never, desc: false }, ["name"])).toEqual({});
  });
});

describe("refreshTokenCookieOpts", () => {
  it("defaults outside production", () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    expect(refreshTokenCookieOpts()).toEqual({
      cookieName: "refreshToken", path: "/", httpOnly: true,
      secure: false, sameSite: "strict", maxAge: 60 * 60 * 24 * 15,
    });
    process.env.NODE_ENV = "production";
    expect(refreshTokenCookieOpts()).toMatchObject({ secure: true, sameSite: "lax" });
    expect(refreshTokenCookieOpts({ secure: false, maxAge: 5 })).toMatchObject({ secure: false, maxAge: 5 });
    process.env.NODE_ENV = prev;
  });
});

describe("error mapping", () => {
  it("defineErrorMapping identity; module map complete", () => {
    const m = defineErrorMapping({ X: { statusCode: 400, responseMessage: "x" } });
    expect(m.X.statusCode).toBe(400);
    for (const code of Object.values(ModuleErrorCode)) {
      expect(ModuleErrorResponseMap[code].statusCode).toBeGreaterThanOrEqual(400);
    }
    expect(ModuleErrorResponseMap[ModuleErrorCode.MODULE_NAME_CONFLICT].statusCode).toBe(409);
  });
});

describe("schemas", () => {
  it("findManyQuerySchema defaults and coercion", () => {
    expect(findManyQuerySchema.parse({})).toEqual({ page: 0, pageSize: 10, filters: {}, orderBy: {} });
    expect(findManyQuerySchema.parse({ page: "2", pageSize: "5" })).toMatchObject({ page: 2, pageSize: 5 });
    expect(findManyQuerySchema.safeParse({ page: -1 }).success).toBe(false);
  });
  it("response/paginated/server-error/auth-header shapes", () => {
    expect(createResponseSchema(z.string()).parse({ data: "x", success: true })).toEqual({ data: "x", success: true });
    expect(createPaginatedResponseSchema(z.array(z.number())).parse({
      data: { list: [1], totalCount: 1, totalPages: 1 }, success: true,
    }).data.totalCount).toBe(1);
    expect(ServerErrorSchema.parse({ success: false, type: "server", code: "SERVER_ERROR", message: "m" }).code).toBe("SERVER_ERROR");
    expect(AuthorizationHeaderSchema.safeParse({ authorization: "Bearer abc" }).success).toBe(true);
    expect(AuthorizationHeaderSchema.safeParse({ authorization: "abc" }).success).toBe(false);
  });
});
