import { z } from "@avuny/zod"
import { domainErrorEnvelope, successEnvelope } from "./envelope.js"

/** One declared response in a route's `responses` map. */
export interface RouteResponse {
  description: string
  content: { "application/json": { schema: z.ZodType } }
}

/**
 * Declare a success response. The schema goes through `successEnvelope`, so
 * the envelope decision (plan P-1) is made in one file rather than nine.
 */
export const jsonOk = <T extends z.ZodType>(description: string, schema: T): RouteResponse => ({
  description,
  content: { "application/json": { schema: successEnvelope(schema) } },
})

/**
 * Declare an error response carrying exactly the codes that status can
 * answer with. The enum narrows to `codes`, so the generated client narrows
 * per status instead of accepting any domain code everywhere.
 *
 * `alsoAnswers` is for a status that can answer a second, different body: the
 * router's validation hook replies 422 with its own envelope before a handler
 * ever runs, so a 422 declared with only the domain shape is a contract that
 * lies about half its own status. The caller passes the envelope schema and
 * both shapes are declared, in that order. It stays a parameter rather than a
 * second helper so every response entry is still declared through this
 * function, which is what the route-convention guard requires.
 */
export const jsonError = <const C extends readonly [string, ...string[]]>(
  description: string,
  codes: C,
  alsoAnswers?: z.ZodType,
): RouteResponse => ({
  description,
  content: {
    "application/json": {
      schema: alsoAnswers
        ? z.union([domainErrorEnvelope(codes), alsoAnswers])
        : domainErrorEnvelope(codes),
    },
  },
})

/**
 * An OpenAPI path template (`/auth/sessions/{sessionId}`) as a Hono path
 * (`/auth/sessions/:sessionId`). Only for router-scoped `use`; a route file
 * registers with `middleware:` and never needs this (plan section 1, note 1).
 */
export const honoPath = (openApiPath: string): string =>
  openApiPath.replace(/\{([^}]+)\}/g, ":$1")
