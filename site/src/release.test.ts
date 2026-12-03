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
it('uses live published metadata without querying GitHub again and does not regress a newer snapshot', async () => {
  const request = vi.fn()
  const published = {
    version: '1.2.0',
    notesByLanguage: { en: 'English', zh: '中文' },
    assets: [
      {
        name: 'GitGT_1.2.0_x64-setup.exe',
        size: 100,
        url: 'https://github.com/owner/repo/releases/download/v1.2.0/GitGT_1.2.0_x64-setup.exe',
      },
    ],
  }
  const live = await publishedDownloads(
    EMPTY_DOWNLOADS,
    'owner/repo',
    request,
    async () => published,
  )
  expect(live.version).toBe('1.2.0')
  expect(live.notesByLanguage?.zh).toBe('中文')
  expect(request).not.toHaveBeenCalled()
  const newer = { ...live, version: '1.3.0' }
  expect(await publishedDownloads(newer, 'owner/repo', request, async () => published)).toEqual(
    newer,
  )
})
