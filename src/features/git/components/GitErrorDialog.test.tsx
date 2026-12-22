import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { applyLocale, t } from '../i18n'
import type { GitStatus } from '../lib/ipc'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { GitErrorDialog } from './GitErrorDialog'

it('keeps both explicit close controls and ignores backdrop and Escape dismissal', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initial = useUi.getState()
  const initialGit = useGit.getState()
  useGit.setState({ statuses: {} })
  useUi.getState().showGitFailure({
    startedAt: 1765300000000,
    message: 'A merge conflict occurred.',
    root: '/error-dialog-test',
    operation: 'Merge',
    command: 'git merge topic',
    exitCode: '1',
    truncated: false,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitErrorDialog />))
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog.querySelector(`button[aria-label="${t('common.close')}"]`)).not.toBeNull()
    expect(
      dialog.querySelector(`button[aria-label="${t('git.error.returnOperation')}"]`),
    ).toBeNull()
    const footerClose = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('common.close'),
    )!
    expect(footerClose).toBeDefined()
    const recordHeader = dialog.querySelector<HTMLElement>('[data-command-record-header]')!
    expect(recordHeader.textContent).toContain(t('git.commandHistory.failure'))
    expect(recordHeader.textContent).toContain('MERGE')
    expect(recordHeader.textContent).toContain('git merge topic')

    host
      .querySelector<HTMLElement>('[data-shortcut-dialog]')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(useUi.getState().gitFailure).not.toBeNull()

    await act(async () =>
      dialog.querySelector<HTMLButtonElement>(`button[aria-label="${t('common.close')}"]`)!.click(),
    )
    expect(useUi.getState().gitFailure).toBeNull()

    await act(async () =>
      useUi.getState().showGitFailure({
        startedAt: 1765300000000,
        message: 'A merge conflict occurred.',
        root: '/error-dialog-test',
        operation: 'Merge',
        command: 'git merge topic',
        exitCode: '1',
        truncated: false,
      }),
    )
    const footerCloseAfterReopen = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('common.close'),
    )!
    await act(async () => footerCloseAfterReopen.click())
    expect(useUi.getState().gitFailure).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useUi.setState(initial, true)
    useGit.setState(initialGit, true)
    vi.unstubAllGlobals()
  }
})

it('offers Return only when an operation is active without unresolved conflicts', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initialUi = useUi.getState()
  const initialGit = useGit.getState()
  const root = '/error-dialog-return-test'
  const status = (conflicts: GitStatus['conflicts']): GitStatus => ({
    isRepo: true,
    branch: 'main',
    head: 'abc123',
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts,
    operation: { kind: 'cherry-pick', label: 'Cherry-pick', canSkip: true },
    pendingMessage: '',
    error: null,
  })
  const abortOperation = vi.fn(async () => true)
  useGit.setState({
    statuses: { [root]: status([{ path: 'conflict.ts', status: 'UU' }]) },
    abortOperation,
  })
  useUi.getState().showGitFailure({
    startedAt: 1765300000000,
    message: 'The cherry-pick became empty.',
    root,
    operation: 'Cherry-pick',
    command: 'git cherry-pick abc123',
    exitCode: '1',
    truncated: false,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitErrorDialog />))
    const label = t('git.error.returnOperation')
    expect(host.querySelector(`button[aria-label="${label}"]`)).toBeNull()

    await act(async () => useGit.setState({ statuses: { [root]: status([]) } }))
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!
    const returnButton = dialog.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
    expect(returnButton.className).toContain('text-danger')
    expect(
      [...dialog.querySelectorAll<HTMLButtonElement>('button')]
        .slice(1)
        .map((button) => button.textContent?.trim()),
    ).toEqual([t('common.close'), t('git.error.copy'), label])

    await act(async () => {
      returnButton.click()
      await Promise.resolve()
    })
    expect(abortOperation).toHaveBeenCalledWith(root, { skipConfirmation: true })
    expect(useUi.getState().gitFailure).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useUi.setState(initialUi, true)
    useGit.setState(initialGit, true)
    vi.unstubAllGlobals()
  }
})

it('offers hook bypass before Return only for a continuable hook failure', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initialUi = useUi.getState()
  const initialGit = useGit.getState()
  const root = '/error-dialog-hook-test'
  const activeStatus: GitStatus = {
    isRepo: true,
    branch: 'topic',
    head: 'abc123',
    ahead: 0,
    behind: 0,
    staged: [],
    changes: [],
    untracked: [],
    conflicts: [],
    operation: { kind: 'rebase', label: 'Rebase', canSkip: false },
    pendingMessage: 'edited commit message',
    error: null,
  }
  const conflictedStatus: GitStatus = {
    ...activeStatus,
    conflicts: [{ path: 'conflict.ts', status: 'UU' }],
  }
  const continueOperation = vi.fn(async () => true)
  useGit.setState({ statuses: { [root]: conflictedStatus }, continueOperation })
  useUi.getState().showGitFailure({
    startedAt: 1765300000000,
    message: 'custom commit hook rejected this commit',
    root,
    operation: 'Interactive rebase',
    command: 'git rebase -i --rebase-merges main',
    exitCode: '1',
    truncated: false,
    hookFailure: true,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitErrorDialog />))
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!
    const bypassLabel = t('git.error.bypassHooksContinue')
    const returnLabel = t('git.error.returnOperation')
    expect(dialog.querySelector(`button[aria-label="${bypassLabel}"]`)).toBeNull()
    expect(dialog.querySelector(`button[aria-label="${returnLabel}"]`)).toBeNull()

    await act(async () => useGit.setState({ statuses: { [root]: activeStatus } }))
    const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('button')]
    const bypassButton = dialog.querySelector<HTMLButtonElement>(
      `button[aria-label="${bypassLabel}"]`,
    )!
    const returnButton = dialog.querySelector<HTMLButtonElement>(
      `button[aria-label="${returnLabel}"]`,
    )!
    expect(buttons.indexOf(bypassButton)).toBeLessThan(buttons.indexOf(returnButton))

    await act(async () => {
      bypassButton.click()
      await Promise.resolve()
    })
    expect(continueOperation).toHaveBeenCalledWith(root, 'edited commit message', {
      bypassHooks: true,
    })
    expect(useUi.getState().gitFailure).toBeNull()

    await act(async () => {
      useGit.setState({ statuses: { [root]: { ...activeStatus, operation: null } } })
      useUi.getState().showGitFailure({
        startedAt: 1765300000000,
        message: 'hook failure',
        root,
        operation: 'Rebase',
        command: 'git rebase --continue',
        exitCode: '1',
        truncated: false,
        hookFailure: true,
      })
    })
    expect(host.querySelector(`button[aria-label="${bypassLabel}"]`)).toBeNull()

    const retry = vi.fn(async () => true)
    await act(async () => {
      useGit.setState({ statuses: {} })
      useUi.getState().showGitFailure({
        startedAt: 1765300000000,
        message: 'pre-push hook rejected the operation',
        root,
        operation: 'Push',
        command: 'git push origin topic',
        exitCode: '1',
        truncated: false,
        hookFailure: true,
        retryHookFailure: retry,
      })
    })
    expect(host.querySelector(`button[aria-label="${bypassLabel}"]`)).toBeNull()
    expect(retry).not.toHaveBeenCalled()

    // A hook failure from an independent push must never continue or abort a paused operation.
    const pending = { ...activeStatus, conflicts: [{ path: 'file.ts', status: 'UU' }] }
    for (const status of [activeStatus, pending]) {
      await act(async () => {
        useGit.setState({ statuses: { [root]: status } })
        useUi.getState().showGitFailure({
          startedAt: 1765300000000,
          message: 'pre-push refused',
          root,
          operation: 'Push',
          command: 'git push origin topic',
          exitCode: '1',
          truncated: false,
          hookFailure: true,
          standaloneOperation: 'push',
          retryHookFailure: retry,
        })
      })
      expect(host.querySelector(`button[aria-label="${returnLabel}"]`)).toBeNull()
      const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${bypassLabel}"]`)!
      await act(async () => button.click())
      expect(useUi.getState().gitFailure).toBeNull()
    }
    expect(retry).toHaveBeenCalledTimes(2)
    expect(continueOperation).toHaveBeenCalledTimes(1)
    await act(async () => {
      useUi.getState().showGitFailure({
        startedAt: 1765300000000,
        message: 'push refused without a retry snapshot',
        root,
        operation: 'Push',
        command: 'git push origin topic',
        exitCode: '1',
        truncated: false,
        hookFailure: true,
        standaloneOperation: 'push',
      })
    })
    expect(host.querySelector(`button[aria-label="${bypassLabel}"]`)).toBeNull()
    expect(host.querySelector(`button[aria-label="${returnLabel}"]`)).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useUi.setState(initialUi, true)
    useGit.setState(initialGit, true)
    vi.unstubAllGlobals()
  }
})
