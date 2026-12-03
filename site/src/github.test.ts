import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadRepositoryStars, normalizeRepository, watchRepositoryStars } from './github'

beforeEach(() => sessionStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})
const signal = () => new AbortController().signal

it('never requests an unconfigured or invalid repository', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const repository of ['', '../repo', 'owner/..', 'https://github.com/owner/repo']) {
    expect(normalizeRepository(repository)).toBe('')
    expect(await loadRepositoryStars(repository, signal())).toBeUndefined()
  }
  expect(fetch).not.toHaveBeenCalled()
})

it('requests a fresh count each time, including genuine zero, without trusting the old hour cache', async () => {
  sessionStorage.setItem(
    'dev.gitgt.desktop.website.github',
    JSON.stringify({ repository: 'owner/repo', count: 0, time: Date.now() }),
  )
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ stargazers_count: 0 })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ stargazers_count: 1 })))
  vi.stubGlobal('fetch', fetch)
  expect(await loadRepositoryStars('owner/repo', signal())).toBe(0)
  expect(await loadRepositoryStars('owner/repo', signal())).toBe(1)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store' })
})

it('keeps navigation available on rate limits, malformed data and oversized responses', async () => {
  for (const response of [
    new Response('{}', { status: 403 }),
    new Response(JSON.stringify({ stargazers_count: -1 })),
    new Response(JSON.stringify({ stargazers_count: '10' })),
    new Response('x'.repeat(65537)),
  ]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    expect(await loadRepositoryStars('owner/repo', signal())).toBeUndefined()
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
  const request = loadRepositoryStars('owner/repo', controller.signal)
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

it('shows unavailable as a dash rather than inventing zero', async () => {
  const { header } = await import('./shared')
  document.body.innerHTML = header('en', 'light')
  expect(document.querySelector('[data-star-count]')?.textContent).toBe('—')
  document.body.innerHTML = header('en', 'light', 0)
  expect(document.querySelector('[data-star-count]')?.textContent).toBe('0')
})
it('refreshes on foreground return, deduplicates events and releases listeners without idle polling', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(0)
  let visible = true
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() =>
    visible ? 'visible' : 'hidden',
  )
  const fetch = vi
    .fn()
    .mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ stargazers_count: 7 }))),
    )
  vi.stubGlobal('fetch', fetch)
  const controller = new AbortController(),
    count = vi.fn()
  watchRepositoryStars('owner/repo', 60000, controller.signal, count)
  await vi.advanceTimersByTimeAsync(0)
  expect(count).toHaveBeenCalledWith(7)
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetch).toHaveBeenCalledOnce()
  visible = false
  window.dispatchEvent(new Event('focus'))
  expect(fetch).toHaveBeenCalledOnce()
  visible = true
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('focus'))
  await vi.advanceTimersByTimeAsync(0)
  expect(fetch).toHaveBeenCalledTimes(2)
  controller.abort()
  await vi.advanceTimersByTimeAsync(60000)
  window.dispatchEvent(new Event('focus'))
  document.dispatchEvent(new Event('visibilitychange'))
  expect(fetch).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
})
