import type { IncomingMessage, ServerResponse } from 'node:http'
import app from '../app.config.json' with { type: 'json' }
import { normalizeRepository } from '../site/src/repository.ts'
import { publicDownloads } from '../scripts/public-release.mjs'

/** Read published public metadata only; never a draft or arbitrary user-provided URL. */
export default async function githubRelease(request: IncomingMessage, response: ServerResponse) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  if (request.method !== 'GET') {
    response.statusCode = 405
    response.setHeader('Allow', 'GET')
    response.end(JSON.stringify({ error: 'method' }))
    return
  }
  const repository = normalizeRepository(process.env.VITE_PUBLIC_REPOSITORY || app.repository)
  if (!repository) {
    response.statusCode = 404
    response.end('{}')
    return
  }
  const controller = new AbortController()
  let disconnected = false
  const close = () => {
    disconnected = true
    controller.abort()
  }
  response.once('close', close)
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    const manifest = await publicDownloads(repository, controller.signal)
    if (disconnected) return
    if (controller.signal.aborted) throw new Error('Timed out')
    response.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-if-error=300')
    response.statusCode = 200
    response.end(JSON.stringify(manifest))
  } catch {
    if (!disconnected) {
      response.statusCode = 503
      response.end(JSON.stringify({ error: 'unavailable' }))
    }
  } finally {
    clearTimeout(timeout)
    response.removeListener('close', close)
  }
}
