import { z } from "@avuny/zod"
import { createDomainErrorResponseSchema } from "@avuny/utils"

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

/** Domain-error body shape. Today: books' `{type,success:false,code,message}`. */
export const domainErrorEnvelope = (codes: readonly string[]): z.ZodType =>
  createDomainErrorResponseSchema([...codes])
