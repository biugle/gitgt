import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { GitBranchTarget, GitMergeDialogOptions, GitPreferences, GitStatus } from '../lib/ipc'
import { applyLocale, t } from '../i18n'
import { useGit } from '../store/git'
import { useWorkspace } from '../store/workspace'
import { GitDialogs } from './GitDialogs'

const branch = {
  name: 'release/next',
  kind: 'local' as const,
  current: false,
  upstream: '',
  sha: 'a'.repeat(40),
  time: 1,
  subject: 'release',
}

async function mountMerge(
  integrate: (
    root: string,
    target: GitBranchTarget,
    rebase: boolean,
    options?: GitMergeDialogOptions,
  ) => Promise<boolean>,
  projectPreferences?: Partial<GitPreferences>,
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initialGit = useGit.getState()
  const initialWorkspace = useWorkspace.getState()
  const root = '/merge-dialog-test'
  useGit.setState({
    busy: null,
    integrateBranch: integrate,
    projectPreferences: projectPreferences
      ? {
          [root]: { ...initialGit.preferences, ...projectPreferences },
        }
      : {},
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'merge-dialog-test', isGitRepo: true }],
    activeRootId: root,
  })
  const close = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  await act(async () =>
    renderer.render(
      <GitDialogs dialog={{ kind: 'merge', root, current: 'main', branch }} onClose={close} />,
    ),
  )
  return {
    close,
    host,
    root,
    restore: async () => {
      await act(async () => renderer.unmount())
      host.remove()
      useGit.setState(initialGit, true)
      useWorkspace.setState(initialWorkspace, true)
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    },
  }
}

it('defaults both merge options on and passes the current choices to Git', async () => {
  const integrate = vi.fn(
    async (
      _root: string,
      _target: GitBranchTarget,
      _rebase: boolean,
      _options?: GitMergeDialogOptions,
    ) => true,
  )
  const { close, host, root, restore } = await mountMerge(integrate)
  try {
    const commit = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.settings.mergeAutoCommit')}"]`,
    )!
    const log = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.settings.mergeLog')}"]`,
    )!
    expect(commit.checked).toBe(true)
    expect(log.checked).toBe(true)
    await act(async () => log.click())
    await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    expect(integrate).toHaveBeenCalledWith(
      root,
      expect.objectContaining({ name: branch.name, kind: branch.kind }),
      false,
      { commit: true, log: false },
    )
    expect(close).toHaveBeenCalledOnce()
  } finally {
    await restore()
  }
})

it('uses project merge defaults over global configuration', async () => {
  const integrate = vi.fn(
    async (
      _root: string,
      _target: GitBranchTarget,
      _rebase: boolean,
      _options?: GitMergeDialogOptions,
    ) => true,
  )
  const { host, restore } = await mountMerge(integrate, {
    mergeAutoCommit: false,
    mergeLog: false,
  })
  try {
    expect(
      host.querySelector<HTMLInputElement>(
        `input[aria-label="${t('git.settings.mergeAutoCommit')}"]`,
      )!.checked,
    ).toBe(false)
    expect(
      host.querySelector<HTMLInputElement>(`input[aria-label="${t('git.settings.mergeLog')}"]`)!
        .checked,
    ).toBe(false)
  } finally {
    await restore()
  }
})

it('closes the merge dialog when Git leaves an operation for recovery', async () => {
  const integrate = vi.fn(
    async (
      root: string,
      _target: GitBranchTarget,
      _rebase: boolean,
      _options?: GitMergeDialogOptions,
    ) => {
      const status: GitStatus = {
        isRepo: true,
        branch: 'main',
        head: 'b'.repeat(40),
        ahead: 0,
        behind: 0,
        staged: [],
        changes: [],
        untracked: [],
        conflicts: [],
        operation: { kind: 'merge', label: 'Merge', canSkip: false },
        pendingMessage: 'Merge branch release/next',
        error: null,
      }
      useGit.setState((state) => ({ statuses: { ...state.statuses, [root]: status } }))
      return false
    },
  )
  const { close, host, restore } = await mountMerge(integrate)
  try {
    await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    expect(close).toHaveBeenCalledOnce()
  } finally {
    await restore()
  }
})
