import { readLimitedJson } from '../../src/shared/http'
import app from '../../app.config.json'

const cacheKey = `${app.identifier}.website.github`

export function normalizeRepository(value: string): string {
  return /^[\w.-]+\/[\w.-]+$/.test(value) &&
    value.split('/').every((part) => part !== '.' && part !== '..')
    ? value
    : ''
}

/** One bounded request, one compact cache record, no polling or retained repository response. */
export async function loadRepositoryStars(
  repository: string,
  cacheTtlMs: number,
  signal: AbortSignal,
): Promise<number | undefined> {
  if (!normalizeRepository(repository) || signal.aborted) return
  const now = Date.now()
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey) ?? 'null')
    if (
      cached?.repository === repository &&
      Number.isSafeInteger(cached.count) &&
      cached.count >= 0 &&
      Number.isFinite(cached.time) &&
      cached.time <= now &&
      now - cached.time < cacheTtlMs
    )
      return cached.count
  } catch {
    /* Repository navigation remains available when cache storage is unavailable. */
  }
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(abort, 10_000)
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}`, {
      signal: controller.signal,
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    })
    const data = (await readLimitedJson(response, 64 * 1024)) as { stargazers_count?: unknown }
    const count = data?.stargazers_count
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || signal.aborted)
      return
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ repository, count, time: Date.now() }))
    } catch {
      /* The count can still be displayed without caching. */
    }
    return count
  } catch {
    return undefined
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}

export const githubIcon =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 19c-4 1-4-2-6-2m12 5v-4a3.5 3.5 0 0 0-1-3c3.5-.4 7-1.7 7-6a5 5 0 0 0-1.5-3.5 4.6 4.6 0 0 0-.1-3.5S18 1.6 15 3a12 12 0 0 0-6 0C6 1.6 4.6 2 4.6 2a4.6 4.6 0 0 0-.1 3.5A5 5 0 0 0 3 9c0 4.3 3.5 5.6 7 6a3.5 3.5 0 0 0-1 3v4"/></svg>'
export const starIcon =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/></svg>'
