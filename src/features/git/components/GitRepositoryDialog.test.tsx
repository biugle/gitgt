import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitRepositoryDialog } from './GitRepositoryDialog'
import { api, type GitBranchPage } from '../lib/ipc'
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
