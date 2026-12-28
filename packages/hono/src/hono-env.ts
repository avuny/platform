import "hono" // needed so TS loads this file for module augmentation
import type { Logger } from "@avuny/logger"
declare module "hono" {
  interface ContextVariableMap {
    // Optional on purpose: requestId is set by requestLogger, and an app
    // that never mounted it has no effective id. Declaring it `string`
    // would let the next call site write it straight into an audit row and
    // land `undefined` in the column; optional makes the compiler force the
    // null-handling at each site (#304, external pass 8150116713 P2-2).
    requestId: string | undefined
    organizationId: string
    user: { id: string }
    lang: string
    logger: Logger
  }
}
