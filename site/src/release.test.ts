import { expect, it, vi } from 'vitest'
import { publishedDownloads } from './release'
import { EMPTY_DOWNLOADS } from './downloads.mjs'

it('replaces a stale static snapshot after a tag-only release without a site deployment', async () => {
  const result = await publishedDownloads(
    { ...EMPTY_DOWNLOADS, version: '1.0.0' },
    'owner/repo',
    async () => ({ tag_name: 'v1.1.0', assets: [] }),
  )
  expect(result.version).toBe('1.1.0')
})
it('keeps local acceptance offline and preserves valid published metadata on rate limits', async () => {
  const request = vi.fn().mockRejectedValue(new Error('Release request failed: 403'))
  const snapshot = { ...EMPTY_DOWNLOADS, version: '1.0.0' }
  expect(await publishedDownloads({ ...snapshot, local: true }, 'owner/repo', request)).toEqual({
    ...snapshot,
    local: true,
  })
  expect(request).not.toHaveBeenCalled()
  expect(await publishedDownloads(snapshot, 'owner/repo', request)).toEqual(snapshot)
  await expect(publishedDownloads(EMPTY_DOWNLOADS, 'owner/repo', request)).rejects.toThrow('403')
})
it('shows the honest unpublished state for a repository without releases', async () => {
  expect(
    await publishedDownloads(EMPTY_DOWNLOADS, 'owner/repo', async () => {
      throw new Error('Release request failed: 404')
    }),
  ).toEqual(EMPTY_DOWNLOADS)
})
