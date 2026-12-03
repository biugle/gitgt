import { readLimitedJson } from '../../src/shared/http'
import { normalizeRepository } from './repository'
export { normalizeRepository } from './repository'

/** Each explicit refresh reads GitHub, rather than treating a stored count as live data. */
export async function loadRepositoryStars(
  repository: string,
  signal: AbortSignal,
): Promise<number | undefined> {
  if (!normalizeRepository(repository) || signal.aborted) return
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(abort, 10_000)
  try {
    let data: { stargazers_count?: unknown }
    try {
      const response = await fetch('/api/github-stars', {
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      })
      data = (await readLimitedJson(response, 64 * 1024)) as typeof data
    } catch {
      if (controller.signal.aborted) return
      const response = await fetch(`https://api.github.com/repos/${repository}`, {
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })
      data = (await readLimitedJson(response, 64 * 1024)) as typeof data
    }
    const count = data?.stargazers_count
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || signal.aborted)
      return
    return count
  } catch {
    return undefined
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

/** Foreground events refresh after a minimum interval; no polling is scheduled. */
export function watchRepositoryStars(
  repository: string,
  refreshMinIntervalMs: number,
  signal: AbortSignal,
  onCount: (count: number | undefined) => void,
): void {
  let reading = false,
    lastAttempt = -Infinity
  const refresh = () => {
    if (
      signal.aborted ||
      reading ||
      document.visibilityState === 'hidden' ||
      Date.now() - lastAttempt < refreshMinIntervalMs
    )
      return
    reading = true
    lastAttempt = Date.now()
    void loadRepositoryStars(repository, signal)
      .then((count) => {
        if (!signal.aborted) onCount(count)
      })
      .finally(() => {
        reading = false
      })
  }
  window.addEventListener('focus', refresh, { signal })
  document.addEventListener('visibilitychange', refresh, { signal })
  refresh()
}

export const githubIcon =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 19c-4 1-4-2-6-2m12 5v-4a3.5 3.5 0 0 0-1-3c3.5-.4 7-1.7 7-6a5 5 0 0 0-1.5-3.5 4.6 4.6 0 0 0-.1-3.5S18 1.6 15 3a12 12 0 0 0-6 0C6 1.6 4.6 2 4.6 2a4.6 4.6 0 0 0-.1 3.5A5 5 0 0 0 3 9c0 4.3 3.5 5.6 7 6a3.5 3.5 0 0 0-1 3v4"/></svg>'
export const starIcon =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/></svg>'
