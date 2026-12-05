import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitRepositoryDialog } from './GitRepositoryDialog'
import { api, type GitBranchPage, type GitRepositoryRefs } from '../lib/ipc'
import { useGit } from '../store/git'
import { applyLocale, t } from '../i18n'
it('keeps the same focused search input and caret through debounced branch reads', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const page: GitBranchPage = {
    current: 'main',
    detached: false,
    head: 'a'.repeat(40),
    branches: [],
    remotes: [],
    hasMore: false,
    nextCursor: '',
  }
  let finish!: (value: GitBranchPage) => void
  vi.spyOn(api, 'gitBranchPage')
    .mockResolvedValueOnce(page)
    .mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog
          root="/focus-test"
          mode="branches"
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(host.querySelector('input')).not.toBeNull()))
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.repo.deleteBranches'))!
        .click(),
    )
    const input = host.querySelector<HTMLInputElement>('input')!
    input.focus()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'feature',
      )
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.setSelectionRange(3, 3)
    })
    await act(async () => vi.waitFor(() => expect(api.gitBranchPage).toHaveBeenCalledTimes(2)))
    expect(host.querySelector('input')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(3)
    await act(async () => finish(page))
    expect(host.querySelector('input')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('feature')
    expect(input.selectionStart).toBe(3)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('closes the push dialog on its backdrop but not when pressing inside the panel', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const refs: GitRepositoryRefs = {
    head: 'a'.repeat(40),
    current: 'main',
    tagSnapshot: '',
    remotes: [],
    refs: [{ name: 'main', kind: 'local', sha: 'a'.repeat(40), upstream: '' }],
  }
  vi.spyOn(api, 'gitRepositoryRefs').mockResolvedValue(refs)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const close = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog root="/close-test" mode="push" onClose={close} onChanged={() => {}} />,
      ),
    )
    const backdrop = host.querySelector<HTMLElement>('[data-shortcut-dialog]')!
    const panel = host.querySelector<HTMLElement>('[role="dialog"]')!
    await act(async () => panel.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(close).not.toHaveBeenCalled()
    await act(async () => backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(close).toHaveBeenCalledOnce()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
