import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { expect, it, vi, afterEach } from 'vitest'
import githubStars from '../../api/github-stars'
function result() {
  let body = '',
    status = 0
  const headers: Record<string, string> = {}
  const response = Object.assign(new EventEmitter(), {
    statusCode: 0,
    setHeader: (name: string, value: string) => {
      headers[name] = value
    },
    end: (value: string) => {
      body = value
      status = response.statusCode
    },
  })
  return {
    response: response as unknown as ServerResponse,
    read: () => ({ status, headers, body }),
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})
it('returns only the real public count, scopes the upstream and keeps credentials server-side', async () => {
  vi.stubEnv('GITHUB_API_TOKEN', 'test-token')
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ stargazers_count: 1, private: false, other: 'ignored' })),
    )
  vi.stubGlobal('fetch', fetch)
  const output = result()
  await githubStars({ method: 'GET' } as IncomingMessage, output.response)
  expect(output.read().status).toBe(200)
  expect(JSON.parse(output.read().body)).toEqual({ stargazers_count: 1 })
  expect(output.read().headers['Cache-Control']).toContain('s-maxage=60')
  expect(fetch.mock.calls[0][0]).toBe('https://api.github.com/repos/biugle/gitgt')
  expect(fetch.mock.calls[0][1]).toMatchObject({
    redirect: 'error',
    headers: { Authorization: 'Bearer test-token' },
  })
  expect(output.read().body).not.toContain('token')
})
it('rejects writes without requesting GitHub and never fabricates zero for upstream failure', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 403 }))
  vi.stubGlobal('fetch', fetch)
  const write = result()
  await githubStars({ method: 'POST' } as IncomingMessage, write.response)
  expect(write.read().status).toBe(405)
  expect(fetch).not.toHaveBeenCalled()
  const failed = result()
  await githubStars({ method: 'GET' } as IncomingMessage, failed.response)
  expect(failed.read()).toMatchObject({ status: 503, headers: { 'Cache-Control': 'no-store' } })
  expect(failed.read().body).not.toContain('stargazers_count')
})
it('cancels upstream reads when the visitor disconnects', async () => {
  const fetch = vi.fn(
    (_url, options) =>
      new Promise((_resolve, reject) =>
        options.signal.addEventListener('abort', () => reject(new Error('aborted'))),
      ),
  )
  vi.stubGlobal('fetch', fetch)
  const output = result()
  const pending = githubStars({ method: 'GET' } as IncomingMessage, output.response)
  output.response.emit('close')
  await pending
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
  expect(output.response.listenerCount('close')).toBe(0)
  expect(output.read().body).toBe('')
})

it('returns an unavailable response on timeout instead of leaving the connection open', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new Error('timeout')))
        }),
    ),
  )
  const output = result()
  const pending = githubStars({ method: 'GET' } as IncomingMessage, output.response)
  await vi.advanceTimersByTimeAsync(5000)
  await pending
  expect(output.read().status).toBe(503)
  expect(output.response.listenerCount('close')).toBe(0)
})
