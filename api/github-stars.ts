import type { IncomingMessage, ServerResponse } from 'node:http'
import app from '../app.config.json' with { type: 'json' }
import { normalizeRepository } from '../site/src/repository.ts'
import { readLimitedJson } from '../src/shared/http.ts'

/** Public repository metadata only. The optional token stays in the server environment. */
export default async function githubStars(request: IncomingMessage, response: ServerResponse) {
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    response.statusCode = 405
    response.end(JSON.stringify({ error: 'method' }))
    return
  }
  const repository = normalizeRepository(process.env.VITE_PUBLIC_REPOSITORY || app.repository)
  if (!repository) {
    response.statusCode = 404
    response.end(JSON.stringify({ error: 'repository' }))
    return
  }
  const controller = new AbortController()
  let disconnected = false
  const abort = () => {
    disconnected = true
    controller.abort()
  }
  response.once('close', abort)
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const token = process.env.GITHUB_API_TOKEN
    const upstream = await fetch(`https://api.github.com/repos/${repository}`, {
      signal: controller.signal,
      redirect: 'error',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'GitGT-website',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
    const data = (await readLimitedJson(upstream, 64 * 1024)) as { stargazers_count?: unknown }
    const count = data.stargazers_count
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0)
      throw new Error('Invalid count')
    if (disconnected) return
    if (controller.signal.aborted) throw new Error('Timed out')
    response.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60')
    response.statusCode = 200
    response.end(JSON.stringify({ stargazers_count: count }))
  } catch {
    if (!disconnected) {
      response.statusCode = 503
      response.end(JSON.stringify({ error: 'unavailable' }))
    }
  } finally {
    clearTimeout(timeout)
    response.removeListener('close', abort)
  }
}
