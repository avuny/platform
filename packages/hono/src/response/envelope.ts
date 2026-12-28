import { z } from "@avuny/zod"

// The single switch for the response-envelope decision (plan P-1). Books
// answers `{success:true,data}` and `{success:false,code,message,type}`;
// platform answers a bare success body and `{error,messageKey,msg}`. That
// decision is Khaled's and it is parked, so both shapes sit behind these two
// functions: when it is ruled, these change and every route declaration
// follows without a route file being touched.
//
// Nothing else in the repository may build a response schema by hand - a
// hand-built one would survive the switch and become the divergence that
// outlives the ruling.

/** Success body shape. Identity today: platform ships a bare success body. */
export const successEnvelope = <T extends z.ZodType>(schema: T): z.ZodType => schema

/**
 * Domain-error body shape. Today: the platform's own wire error,
 * `{error, messageKey, msg}` - the shape `packages/auth` answers with
 * (`authErrorSchema` in `packages/auth/src/contracts.ts`) and the one
 * `respondError` builds. `error` narrows to the codes the status can answer
 * with, so the generated client narrows per status.
 *
 * This used to declare books' `{type,success:false,code,message}`. That was
 * wrong for every route the platform actually has: the declaration and the
 * runtime body disagreed, so OpenAPI described a body no handler returns.
 * The books shape arrives with the envelope ruling (P-1), here, and not
 * before.
 */
export const domainErrorEnvelope = (codes: readonly string[]): z.ZodType =>
  z.object({
    error: z.enum([...codes] as [string, ...string[]]),
    messageKey: z.string(),
    msg: z.string(),
  })
