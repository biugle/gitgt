import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { GitStatus } from '../git/lib/ipc'
import { aiApi, type AiContext } from './api'
import { completeCommitSubject, useCommitSuggestion } from './commit-suggestion'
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

it('reuses a draft when unchanged content moves between the index and worktree', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const snapshot = {
    fingerprint: 'before-staging',
    draftFingerprint: 'same-worktree',
    estimatedTokens: 10,
    large: false,
    truncated: false,
  }
  const context = vi.spyOn(aiApi, 'context').mockResolvedValue(snapshot)
  const run = vi.spyOn(aiApi, 'run').mockResolvedValue({ text: 'fix: demo', recovered: false })
  const settings = normalizeAi({ enabled: true, agent: 'codex', autoCommit: true })
  const staged: GitStatus = {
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
  const worktree = { ...staged, staged: [], changes: [{ path: 'demo.ts', status: 'M' }] }
  function Probe({ status, epoch }: { status: GitStatus; epoch: number }) {
    const suggestion = useCommitSuggestion('/ai-stable-draft', status, epoch, settings, false, true)
    return <span>{suggestion.suggestion}</span>
  }
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<Probe status={staged} epoch={1} />))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][0].scope.kind).toBe('commitDraft')
    context.mockResolvedValue({ ...snapshot, fingerprint: 'after-staging' })
    await act(async () => renderer.render(<Probe status={worktree} epoch={2} />))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(context).toHaveBeenCalledTimes(2)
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

it.each([
  ['[<项目>-<编号>]feat: add menu', 'feature/WEB-71-menu', 'app.tsx', '[WEB-71]feat: add menu'],
  ['[项目-编号] fix: correct state', 'main', 'app.tsx', '[fed-1] fix: correct state'],
  ['[<project>-<id>] fix: update API', 'main', 'server.rs', '[bed-1] fix: update API'],
  ['[<项目>-<编号>] style: align', 'main', 'style.css', '[style-0] style: align'],
  ['#<编号> fix: update', 'main', 'style.css', '#20261224 fix: update'],
  ['[WEB-42] fix: update', 'feature/WEB-71', 'app.tsx', '[WEB-42] fix: update'],
  ['fix: keep <项目> in the description', 'main', 'app.tsx', 'fix: keep <项目> in the description'],
])('resolves only generated template prefixes in %s', (text, branch, path, expected) => {
  expect(completeCommitSubject(text, branch, [path], new Date(2026, 11, 24))).toBe(expected)
})
