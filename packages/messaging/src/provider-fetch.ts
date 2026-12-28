/**
 * Shared provider HTTP guard for the messaging adapters (#277, parent
 * #136): every provider fetch is bounded by an abort timeout, and
 * every failure surfaces as a sanitised error — provider and status
 * only, never the raw provider body, credentials, OTP code, or
 * invitation link. The raw body is not even read.
 */

/**
 * Parent #136 design decision 11: outbound provider fetches time out
 * after 5s via AbortSignal. Exact default, not a free choice.
 */
export const DEFAULT_PROVIDER_TIMEOUT_MS = 5_000

export function resolveProviderTimeoutMs(timeoutMs?: number): number {
  if (timeoutMs === undefined) return DEFAULT_PROVIDER_TIMEOUT_MS
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(
      "Provider timeout must be a positive number of milliseconds"
    )
  }
  return timeoutMs
}

export async function providerFetch(
  fetchFn: typeof fetch,
  provider: string,
  url: string,
  init: RequestInit,
  timeoutMs?: number
): Promise<Response> {
  const ms = resolveProviderTimeoutMs(timeoutMs)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  ;(timer as { unref?: () => void }).unref?.()
  // Race the fetch against the abort so a provider (or injected fetch)
  // that ignores the signal still cannot hang the caller.
  const timedOut = new Promise<never>((_resolve, reject) => {
    controller.signal.addEventListener(
      "abort",
      () =>
        reject(new Error(`${provider} request timed out after ${ms}ms`)),
      { once: true }
    )
  })
  try {
    return await Promise.race([
      fetchFn(url, { ...init, signal: controller.signal }),
      timedOut,
    ])
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`${provider} request timed out after ${ms}ms`)
    }
    void error
    throw new Error(`${provider} request failed: network error`)
  } finally {
    clearTimeout(timer)
  }
}

export function assertProviderOk(res: Response, failureLabel: string): void {
  if (res.ok) return
  throw new Error(`${failureLabel} (${res.status})`)
}
