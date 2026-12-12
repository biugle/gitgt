import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api, type GitCleanupPreview } from '../lib/ipc'
import { applyLocale } from '../i18n'
import { useGit } from '../store/git'
import GitCleanupDialog from './GitCleanupDialog'

it('states that the full cleanup count exceeds the bounded name preview', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const preview: GitCleanupPreview = {
    kind: 'tags',
    count: 1963,
    names: Array.from({ length: 100 }, (_, index) => `tag-${index.toString().padStart(3, '0')}`),
    omittedNames: Array.from({ length: 1863 }, (_, index) => `omitted-${index}`),
    protected: [],
    unmerged: 0,
    force: false,
    fingerprint: 'preview-test',
  }
  const request = vi.spyOn(api, 'gitCleanupPreview').mockResolvedValue(preview)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitCleanupDialog root="/cleanup-preview-test" kind="tags" onClose={() => {}} />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(request).toHaveBeenCalledOnce()))
    await act(async () =>
      vi.waitFor(() => expect(host.querySelector('[data-cleanup-preview]')).not.toBeNull()),
    )

    const note = host.querySelector<HTMLElement>('[data-cleanup-preview]')!
    expect(note.textContent).toContain('first 100 names')
    expect(note.textContent).toContain('all 1963 candidates')
    expect(host.querySelectorAll('[role="listitem"]')).toHaveLength(100)
    const omitted = host.querySelector<HTMLElement>('[data-tip-omitted="true"]')!
    expect(omitted.textContent).toBe('+ 1863 more')
    expect(omitted.dataset.tip?.split('\n')).toHaveLength(1863)
    expect(omitted.dataset.tip?.split('\n')[0]).toBe('omitted-0')
    expect(omitted.dataset.tip?.split('\n').at(-1)).toBe('omitted-1862')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
