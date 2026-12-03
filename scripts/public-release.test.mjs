import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicReleaseUrl, readPublicText } from './public-release.mjs'
test('published metadata URLs are scoped and never accept arbitrary paths or invalid tags', () => {
  assert.equal(
    publicReleaseUrl('owner/repo', 'downloads.json'),
    'https://github.com/owner/repo/releases/latest/download/downloads.json',
  )
  for (const repo of ['../repo', 'owner/..', 'https://other.example/repo'])
    assert.throws(() => publicReleaseUrl(repo, 'downloads.json'))
  assert.throws(() => publicReleaseUrl('owner/repo', '../secret'))
  assert.throws(() => publicReleaseUrl('owner/repo', 'latest.json', 'vbad'))
})
test('metadata reads stop at their cap and cancel the stream', async () => {
  const previous = globalThis.fetch
  let cancelled = false
  globalThis.fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(101))
        },
        cancel() {
          cancelled = true
        },
      }),
    )
  try {
    await assert.rejects(
      readPublicText('https://example.test', new AbortController().signal, 100),
      /size limit/,
    )
    assert(cancelled)
  } finally {
    globalThis.fetch = previous
  }
})
