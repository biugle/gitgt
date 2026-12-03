import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useGitFilePresence } from './useGitFilePresence'
import { gitFileMenu } from './gitFileMenu'
import { api } from './ipc'
it('disables local actions until a current presence check completes and ignores a replaced menu result', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let finish!: (value: boolean) => void
  const exists = vi
    .spyOn(api, 'gitFileExists')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValue(false)
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  function Menu({ rel }: { rel: string }) {
    const present = useGitFilePresence('/demo', rel)
    return (
      <div>
        {gitFileMenu('/demo', rel, 'a'.repeat(40), false, present)
          .filter((item) => item.type !== 'separator')
          .map((item) => (
            <button key={item.label} disabled={item.disabled}>
              {item.label}
            </button>
          ))}
      </div>
    )
  }
  try {
    await act(async () => root.render(<Menu rel="first.txt" />))
    expect(host.querySelectorAll('button:disabled')).toHaveLength(
      navigator.platform.includes('Mac') ? 3 : 2,
    )
    await act(async () => root.render(<Menu rel="missing.txt" />))
    await act(async () => finish(true))
    expect(host.querySelectorAll('button:disabled')).toHaveLength(
      navigator.platform.includes('Mac') ? 3 : 2,
    )
    expect(cancel).toHaveBeenCalledWith(exists.mock.calls[0][2])
    expect(host.querySelectorAll('button:not(:disabled)')).toHaveLength(3)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
