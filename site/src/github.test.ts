import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadRepositoryStars, normalizeRepository } from './github'

beforeEach(() => sessionStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
const signal = () => new AbortController().signal

it('never requests an unconfigured or invalid repository', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const repository of ['', '../repo', 'owner/..', 'https://github.com/owner/repo']) {
    expect(normalizeRepository(repository)).toBe('')
    expect(await loadRepositoryStars(repository, 1000, signal())).toBeUndefined()
  }
  expect(fetch).not.toHaveBeenCalled()
})

it('retains only a real count, including zero, and reuses the cache without polling', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ stargazers_count: 0 })))
  vi.stubGlobal('fetch', fetch)
  expect(await loadRepositoryStars('owner/repo', 1000, signal())).toBe(0)
  expect(await loadRepositoryStars('owner/repo', 1000, signal())).toBe(0)
  expect(fetch).toHaveBeenCalledOnce()
  expect(sessionStorage.length).toBe(1)
  expect(fetch.mock.calls[0][1].credentials).toBe('omit')
})

it('replaces stale or foreign-repository counts instead of sharing them between products', async () => {
  const fetch = vi
    .fn()
    .mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ stargazers_count: 42 }))),
    )
  vi.stubGlobal('fetch', fetch)
  vi.spyOn(Date, 'now').mockReturnValue(1000)
  await loadRepositoryStars('owner/first', 1000, signal())
  await loadRepositoryStars('owner/second', 1000, signal())
  vi.spyOn(Date, 'now').mockReturnValue(3000)
  await loadRepositoryStars('owner/second', 1000, signal())
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(sessionStorage.length).toBe(1)
})

it('keeps navigation available on rate limits, malformed data and oversized responses', async () => {
  for (const response of [
    new Response('{}', { status: 403 }),
    new Response(JSON.stringify({ stargazers_count: -1 })),
    new Response(JSON.stringify({ stargazers_count: '10' })),
    new Response('x'.repeat(65537)),
  ]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    expect(await loadRepositoryStars('owner/repo', 1000, signal())).toBeUndefined()
    expect(sessionStorage.length).toBe(0)
  }
})

it('aborts an in-flight request on disposal and retains no count', async () => {
  const controller = new AbortController()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          )
        }),
    ),
  )
  const request = loadRepositoryStars('owner/repo', 1000, controller.signal)
  controller.abort()
  expect(await request).toBeUndefined()
  expect(sessionStorage.length).toBe(0)
})

it('uses the configured repository and a genuine localized Star count in the header', async () => {
  vi.stubEnv('VITE_PUBLIC_REPOSITORY', 'owner/repo')
  vi.resetModules()
  const { header } = await import('./shared')
  document.body.innerHTML = header('en', 'system', 1234)
  expect(document.querySelector('.repository-link')?.getAttribute('href')).toBe(
    'https://github.com/owner/repo',
  )
  expect(document.querySelector('.repository-stars')?.getAttribute('title')).toContain('1234')
  expect(document.querySelector('[data-star-count]')?.textContent).toBe('1.2K')
  vi.unstubAllEnvs()
})
