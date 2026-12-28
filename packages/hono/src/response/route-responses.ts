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
 */
export const jsonError = <const C extends readonly [string, ...string[]]>(
  description: string,
  codes: C,
): RouteResponse => ({
  description,
  content: { "application/json": { schema: domainErrorEnvelope(codes) } },
})

/**
 * An OpenAPI path template (`/auth/sessions/{sessionId}`) as a Hono path
 * (`/auth/sessions/:sessionId`). Only for router-scoped `use`; a route file
 * registers with `middleware:` and never needs this (plan section 1, note 1).
 */
export const honoPath = (openApiPath: string): string =>
  openApiPath.replace(/\{([^}]+)\}/g, ":$1")
