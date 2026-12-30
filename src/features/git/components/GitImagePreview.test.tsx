import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { comparisonApi } from '../lib/gitComparison'
import { api } from '../lib/ipc'
import * as errors from '../lib/gitErrors'
import GitImagePreview from './GitImagePreview'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each(['comparison', 'revision'])(
  'retries a cancelled %s image without reviving an abandoned read',
  async (source) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
    const report = vi.spyOn(errors, 'reportGitError').mockImplementation(() => {})
    const read =
      source === 'comparison'
        ? vi.spyOn(comparisonApi, 'image')
        : vi.spyOn(api, 'gitImageComparison')
    let abandon!: (error: unknown) => void
    const cancelled = { code: 'git.readCancelled' }
    read.mockImplementationOnce(
      () =>
        new Promise<Awaited<ReturnType<typeof api.gitImageComparison>>>((_, reject) => {
          abandon = reject
        }),
    )
    read.mockRejectedValueOnce(cancelled)
    read.mockResolvedValueOnce({
      mime: 'image/png',
      before: { data: null, skipped: false },
      after: { data: null, skipped: true },
    })
    const sha = 'a'.repeat(40)
    const comparison = { from: { kind: 'commit', name: sha }, to: { kind: 'worktree' } } as const
    const props = source === 'comparison' ? { comparison } : { sha }
    const host = document.createElement('div')
    const renderer = createRoot(host)
    const render = (rel: string) =>
      act(async () => renderer.render(<GitImagePreview root="/repo" rel={rel} {...props} />))
    try {
      await render('old.png')
      await render('new.png')
      expect(cancel).toHaveBeenCalledWith(read.mock.calls[0][1])
      expect(host.textContent).not.toContain(t('diff.loading'))
      expect(host.textContent).toContain(t('error.git.readCancelled'))
      await act(async () =>
        host.querySelector<HTMLButtonElement>('[role="status"] button')!.click(),
      )
      expect(read).toHaveBeenCalledTimes(3)
      expect(read.mock.calls[2][1]).not.toEqual(read.mock.calls[1][1])
      expect(read.mock.calls[2].slice(2)).toEqual(read.mock.calls[1].slice(2))
      await act(async () => abandon(cancelled))
      expect(host.textContent).toContain(t('diff.previewSkipped'))
      expect(host.textContent).not.toContain(t('error.git.readCancelled'))
      expect(report).not.toHaveBeenCalled()
    } finally {
      await act(async () => renderer.unmount())
    }
  },
)
