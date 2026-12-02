import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitCommitHistory } from './GitCommitHistory'
import { api } from '../lib/ipc'

it('focuses history search after hidden placement and dismisses with Escape', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(api, 'gitCommitHistory').mockResolvedValue({
    messages: ['Recent message'],
    limit: 5,
    usedTemplates: [],
  })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host),
    close = vi.fn()
  try {
    await act(async () =>
      renderer.render(
        <GitCommitHistory root="/test" x={40} y={100} onPick={() => {}} onClose={close} />,
      ),
    )
    const search = document.querySelector<HTMLInputElement>('[role="dialog"] input')!
    expect(document.activeElement).toBe(search)
    await act(async () =>
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    )
    expect(close).toHaveBeenCalledWith(true)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
