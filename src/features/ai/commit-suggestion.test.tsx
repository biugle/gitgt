import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { GitStatus } from '../git/lib/ipc'
import { aiApi, type AiContext } from './api'
import { useCommitSuggestion } from './commit-suggestion'
import { normalizeAi } from './preferences'

it('suspends automatic work while unfocused, cancels obsolete reads and reuses a fresh matching draft', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const snapshot = { fingerprint: 'same', estimatedTokens: 10, large: false, truncated: false }
  let finish!: (context: AiContext) => void
  const context = vi
    .spyOn(aiApi, 'context')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValue(snapshot)
  const run = vi.spyOn(aiApi, 'run').mockResolvedValue({ text: 'fix: demo', recovered: false })
  const cancel = vi.spyOn(aiApi, 'cancel').mockResolvedValue(undefined)
  const settings = normalizeAi({ enabled: true, agent: 'codex' })
  const status: GitStatus = {
    isRepo: true,
    branch: 'main',
    head: 'a',
    ahead: 0,
    behind: 0,
    staged: [{ path: 'demo.ts', status: 'M' }],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: null,
    pendingMessage: '',
    error: null,
  }
  function Probe() {
    const suggestion = useCommitSuggestion('/ai-focus-test', status, 1, settings, false, true)
    return <span>{suggestion.suggestion}</span>
  }
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<Probe />))
    await act(async () => vi.advanceTimersByTimeAsync(5000))
    expect(context).not.toHaveBeenCalled()
    focus.mockReturnValue(true)
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(context).toHaveBeenCalledTimes(1)
    const obsolete = context.mock.calls[0][2]
    focus.mockReturnValue(false)
    await act(async () => window.dispatchEvent(new Event('blur')))
    await act(async () => finish(snapshot))
    expect(cancel).toHaveBeenCalledWith(obsolete)
    expect(run).not.toHaveBeenCalled()
    focus.mockReturnValue(true)
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(run).toHaveBeenCalledTimes(1)
    expect(host.textContent).toBe('fix: demo')
    focus.mockReturnValue(false)
    await act(async () => window.dispatchEvent(new Event('blur')))
    await act(async () => vi.advanceTimersByTimeAsync(5000))
    focus.mockReturnValue(true)
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(context).toHaveBeenCalledTimes(3)
    expect(run).toHaveBeenCalledTimes(1)
    expect(host.textContent).toBe('fix: demo')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
