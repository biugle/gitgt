import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { afterEach, expect, it, vi } from 'vitest'
import githubRelease from '../../api/github-release'
const metadata = {
  version: '1.0.0',
  local: false,
  notesByLanguage: { en: 'English', zh: '中文' },
  assets: [
    {
      name: 'GitGT_1.0.0_x64-setup.exe',
      size: 100,
      url: 'https://github.com/biugle/gitgt/releases/download/v1.0.0/GitGT_1.0.0_x64-setup.exe',
    },
  ],
}
function response() {
  const headers: Record<string, string> = {}
  let body = ''
  const output = Object.assign(new EventEmitter(), {
    statusCode: 0,
    setHeader: (key: string, value: string) => {
      headers[key] = value
    },
    end: (value: string) => {
      body = value
    },
  })
  return {
    output: output as unknown as ServerResponse,
    read: () => ({ headers, body, status: output.statusCode }),
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
it('reads published downloads without an API token and retains both note variants', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(metadata)))
  vi.stubGlobal('fetch', fetch)
  const result = response()
  await githubRelease({ method: 'GET' } as IncomingMessage, result.output)
  expect(result.read().status).toBe(200)
  expect(JSON.parse(result.read().body).notesByLanguage).toEqual(metadata.notesByLanguage)
  expect(fetch.mock.calls[0][0]).toBe(
    'https://github.com/biugle/gitgt/releases/latest/download/downloads.json',
  )
  expect(fetch.mock.calls[0][1].headers).toBeUndefined()
  expect(result.output.listenerCount('close')).toBe(0)
})
it('rejects unpublished/local releases instead of inventing downloads', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...metadata, local: true }))),
  )
  const result = response()
  await githubRelease({ method: 'GET' } as IncomingMessage, result.output)
  expect(result.read().status).toBe(503)
  expect(result.read().body).not.toContain('assets')
})
