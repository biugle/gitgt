import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GitFilesPage } from './GitFilesPage'
import { GitGraphFiles } from './GitGraphFiles'
import { GitStatusFiles } from './GitStatusFiles'
import { api, type GitBranches, type GitRepositoryRefs, type GitStatus } from '../lib/ipc'
import { useGit } from '../store/git'
import { useWorkspace } from '../store/workspace'
import { useUi } from '../store/ui'
import { gitFilesNavigation } from '../lib/gitFilesState'
import { useTabs } from '../store/tabs'
import { useSettings } from '../store/settings'
import { api as shellApi } from '../../../lib/api'
import { DEFAULT_PREFERENCES, normalizePreferences } from '../../../lib/settings'
import { t } from '../i18n'
const repository = '/test/repository'
let host: HTMLDivElement, renderer: Root, status: GitStatus
const blank = (): GitStatus => ({
  isRepo: true,
  branch: 'main',
  head: 'a'.repeat(40),
  ahead: 0,
  behind: 0,
  staged: [],
  changes: [],
  untracked: [],
  conflicts: [],
  operation: null,
  pendingMessage: '',
  error: null,
})

it('reloads edited conflict context without replacing the unchanged status snapshot', async () => {
  await act(async () => {
    await import('./GitConflictPreview')
  })
  status = { ...blank(), conflicts: [{ path: 'conflict.txt', status: 'UU' }] }
  await render()
  await vi.waitFor(() =>
    expect(host.querySelector('[data-conflict-context="added"]')?.textContent).toBe('new\n'),
  )
  const snapshot = useGit.getState().statuses[repository]
  const previousReads = vi.mocked(api.gitConflictPreview).mock.calls.length
  vi.mocked(api.gitDiffFull).mockResolvedValue({
    patch: '@@ -1 +1 @@\n-old\n+externally edited\n',
    binary: false,
    truncated: false,
  })
  vi.mocked(api.gitConflictPreview).mockResolvedValue({
    fingerprint: 'edited',
    blocks: [
      {
        id: 'block',
        before: 'externally edited\n',
        ours: 'ours\n',
        theirs: 'theirs\n',
        startLine: 2,
        endLine: 6,
      },
    ],
    trailing: 'normal tail\n',
    truncated: false,
  })
  await act(async () => useTabs.getState().bump(repository))
  await vi.waitFor(() =>
    expect(host.querySelector('[data-conflict-context="added"]')?.textContent).toBe(
      'externally edited\n',
    ),
  )
  expect(useGit.getState().statuses[repository]).toBe(snapshot)
  expect(api.gitConflictPreview).toHaveBeenCalledTimes(previousReads + 1)
})
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  status = blank()
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  useWorkspace.setState({
    roots: [{ id: repository, name: 'Repo', isGitRepo: true }],
    activeRootId: repository,
  })
  useGit.setState({
    statuses: {},
    busy: null,
    indexPending: {},
    branches: {},
    branchesAt: {},
    branchesLoading: {},
    identities: {
      [repository]: {
        effective: { name: 'User', email: 'user@example.test' },
        global: { name: 'User', email: 'user@example.test' },
        useGlobal: true,
      },
    },
  })
  vi.spyOn(api, 'gitDiffFull').mockResolvedValue({
    patch: '@@ -1 +1 @@\n-old\n+new\n',
    binary: false,
    truncated: false,
  })
  vi.spyOn(api, 'gitConflictPreview').mockResolvedValue({
    fingerprint: 'current',
    blocks: [
      {
        id: 'block',
        before: 'new\n',
        ours: 'ours\n',
        theirs: 'theirs\n',
        startLine: 2,
        endLine: 6,
      },
    ],
    trailing: 'normal tail\n',
    truncated: false,
  })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitFileExists').mockResolvedValue(true)
  vi.spyOn(api, 'gitSigningConfig').mockResolvedValue({
    format: 'ssh',
    key: '',
    program: '',
    ready: false,
  })
  vi.spyOn(api, 'gitStatus').mockImplementation(async () => status)
  vi.spyOn(api, 'gitBranches').mockResolvedValue({ current: 'main', detached: false, branches: [] })
  vi.spyOn(api, 'gitStage').mockResolvedValue(undefined)
  gitFilesNavigation.clear()
  useSettings.setState({ gitRepositoryViews: {} })
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useUi.getState().clearTransient()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function render() {
  useGit.setState({ statuses: { [repository]: status } })
  await act(async () => renderer.render(<GitFilesPage root={repository} />))
}
async function click(element: Element | null) {
  expect(element).not.toBeNull()
  await act(async () => element?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
}
function createDataTransfer(): DataTransfer {
  const values = new Map<string, string>()
  const transfer = {
    types: [] as string[],
    effectAllowed: 'all',
    dropEffect: 'none',
    setData(type: string, value: string) {
      values.set(type, value)
      if (!this.types.includes(type)) this.types.push(type)
    },
    getData: (type: string) => values.get(type) ?? '',
  }
  return transfer as unknown as DataTransfer
}
function dragEvent(type: string, dataTransfer: DataTransfer) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  return event
}
function fileRow(list: Element, path: string) {
  return [...list.querySelectorAll<HTMLElement>('[role="option"]')].find((row) =>
    row.textContent?.includes(path),
  )!
}
describe('Git file status workflow', () => {
  it('centers status marks and file icons in both status and history file lists', async () => {
    status = { ...blank(), untracked: [{ path: 'src/new-file.tsx', status: '?' }] }
    await render()

    const statusRow = fileRow(host.querySelectorAll('[role="listbox"]')[1]!, 'new-file.tsx')
    expect(statusRow.classList).toContain('items-center')
    expect(statusRow.querySelectorAll('.git-file-marker')).toHaveLength(2)
    expect(statusRow.querySelector('.git-file-status')?.classList).toContain('git-file-marker')
    expect(statusRow.querySelector('.git-file-name')?.textContent).toBe('src/new-file.tsx')

    await act(async () =>
      renderer.render(
        <GitGraphFiles
          files={[{ path: 'src/new-file.tsx', status: 'A' }]}
          tree={false}
          selected="src/new-file.tsx"
          onSelect={() => {}}
        />,
      ),
    )
    const historyRow = host.querySelector<HTMLButtonElement>('[role="listitem"]')!
    expect(historyRow.classList).toContain('items-center')
    expect(historyRow.querySelectorAll('.git-file-marker')).toHaveLength(2)
    expect(historyRow.querySelector('.git-file-status')?.classList).toContain('git-file-marker')
    expect(historyRow.querySelector('.git-file-name')?.textContent).toBe('src/new-file.tsx')
  })

  it('aligns the root tree marker with the row checkbox and reserves scroll width only in tree mode', async () => {
    const files = [
      { path: 'root/nested/file.ts', status: 'M' },
      { path: 'root-file.ts', status: 'A' },
    ]
    const props = {
      files,
      selected: new Set<string>(),
      conflicts: new Set<string>(),
      staged: false,
      disabled: false,
      onSelect: vi.fn(),
      onToggle: vi.fn(),
      onSelectAll: vi.fn(),
      onMenu: vi.fn(),
      onDropFiles: vi.fn(),
    }
    await act(async () => renderer.render(<GitStatusFiles {...props} tree />))
    const tree = host.querySelector<HTMLElement>('[role="tree"]')!
    const folder = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(
      (row) => row.getAttribute('title') === 'root',
    )!
    const file = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(
      (row) => row.getAttribute('title') === 'root-file.ts',
    )!
    expect(folder.style.paddingLeft).toBe(file.style.paddingLeft)
    expect(folder.firstElementChild?.classList).toContain('git-file-marker')
    expect(folder.firstElementChild?.classList).toContain('w-[14px]')
    expect(file.firstElementChild?.hasAttribute('data-checkbox-control')).toBe(true)
    expect(tree.firstElementChild?.getAttribute('style')).toContain('min-width:')
    await act(async () => renderer.render(<GitStatusFiles {...props} tree={false} />))
    expect(
      host.querySelector('[role="listbox"]')?.firstElementChild?.getAttribute('style'),
    ).not.toContain('min-width:')
  })

  it('stages and unstages files by dragging them between the two status lists', async () => {
    status = {
      ...blank(),
      staged: [{ path: 'already-staged.txt', status: 'M' }],
      untracked: [{ path: 'new-file.txt', status: '?' }],
    }
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(undefined)
    const unstage = vi.spyOn(useGit.getState(), 'unstage').mockResolvedValue(undefined)
    await render()
    const [stagedList, changesList] = host.querySelectorAll('[role="listbox"]')
    const stagedTransfer = createDataTransfer()
    await act(async () => {
      fileRow(changesList, 'new-file.txt').dispatchEvent(dragEvent('dragstart', stagedTransfer))
      stagedList.dispatchEvent(dragEvent('drop', stagedTransfer))
    })
    expect(stage).toHaveBeenCalledWith(repository, ['new-file.txt'])

    const changesTransfer = createDataTransfer()
    await act(async () => {
      fileRow(stagedList, 'already-staged.txt').dispatchEvent(
        dragEvent('dragstart', changesTransfer),
      )
      changesList.dispatchEvent(dragEvent('drop', changesTransfer))
    })
    expect(unstage).toHaveBeenCalledWith(repository, ['already-staged.txt'])
  })

  it('drags the selected files together in visible list order', async () => {
    status = {
      ...blank(),
      untracked: [
        { path: 'one.txt', status: '?' },
        { path: 'two.txt', status: '?' },
        { path: 'three.txt', status: '?' },
      ],
    }
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(undefined)
    await render()
    const [stagedList, changesList] = host.querySelectorAll('[role="listbox"]')
    const rows = changesList.querySelectorAll<HTMLElement>('[role="option"]')
    await act(async () => rows[0].dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await act(async () =>
      rows[2].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })),
    )
    const transfer = createDataTransfer()
    await act(async () => {
      rows[1].dispatchEvent(dragEvent('dragstart', transfer))
      stagedList.dispatchEvent(dragEvent('drop', transfer))
    })
    expect(JSON.parse(transfer.getData('application/x-gitgt-file-paths'))).toEqual({
      sourceStaged: false,
      paths: ['one.txt', 'two.txt', 'three.txt'],
    })
    expect(stage).toHaveBeenCalledWith(repository, ['one.txt', 'two.txt', 'three.txt'])
  })

  it('prevents dragging conflicted files and omits them from a mixed selection', async () => {
    status = {
      ...blank(),
      untracked: [{ path: 'plain.txt', status: '?' }],
      conflicts: [{ path: 'conflicted.txt', status: 'UU' }],
    }
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(undefined)
    await render()
    const [stagedList, changesList] = host.querySelectorAll('[role="listbox"]')
    const conflictRow = fileRow(changesList, 'conflicted.txt')
    expect(conflictRow.draggable).toBe(false)
    const blockedDrag = dragEvent('dragstart', createDataTransfer())
    await act(async () => conflictRow.dispatchEvent(blockedDrag))
    expect(blockedDrag.defaultPrevented).toBe(true)

    await act(async () =>
      changesList.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }),
      ),
    )
    const transfer = createDataTransfer()
    await act(async () => {
      fileRow(changesList, 'plain.txt').dispatchEvent(dragEvent('dragstart', transfer))
      stagedList.dispatchEvent(dragEvent('drop', transfer))
    })
    expect(JSON.parse(transfer.getData('application/x-gitgt-file-paths'))).toEqual({
      sourceStaged: false,
      paths: ['plain.txt'],
    })
    expect(stage).toHaveBeenCalledWith(repository, ['plain.txt'])
  })

  it('keeps unresolved conflicts in the index until explicit resolution, including visual staging', async () => {
    status = {
      ...blank(),
      conflicts: [{ path: 'conflict.txt', status: 'UU' }],
      operation: { kind: 'merge', label: 'merge', canSkip: false },
      pendingMessage: 'Resolve merge',
    }
    const resolve = vi.spyOn(api, 'gitResolveConflict').mockImplementation(async () => {
      status = { ...status, conflicts: [], staged: [{ path: 'conflict.txt', status: 'M' }] }
    })
    await render()
    expect(host.querySelector('[aria-label="Resolve before committing"] svg')).not.toBeNull()
    expect(host.querySelector('[aria-label="Resolve before committing"]')?.className).toContain(
      'text-conflict',
    )
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true)
    await click(host.querySelector('input[aria-label="Stage conflict.txt"]'))
    expect(api.gitStage).not.toHaveBeenCalled()
    expect(host.querySelectorAll('section')[0].textContent).toContain('Resolve before committing')
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true)
    await click(
      Array.from(host.querySelectorAll('button')).find(
        (button) => button.textContent === 'Keep both sides',
      ) ?? null,
    )
    expect(resolve).toHaveBeenCalledWith(repository, 'conflict.txt', 'both', undefined)
    expect(useGit.getState().statuses[repository].conflicts).toEqual([])
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false)
  })
  it('confirms conflict discard, keeps the correct side, and permits removing selected conflict files', async () => {
    const paths = ['one-conflict.txt', 'two-conflict.txt']
    status = {
      ...blank(),
      conflicts: paths.map((path) => ({ path, status: 'UU' })),
      operation: { kind: 'merge', label: 'merge', canSkip: false },
    }
    const resolve = vi.spyOn(api, 'gitResolveConflict').mockResolvedValue(undefined)
    const remove = vi.spyOn(useGit.getState(), 'removeFiles').mockResolvedValue(undefined)
    await render()
    const changesList = host.querySelectorAll('[role="listbox"]')[1]
    const first = fileRow(changesList, paths[0])
    await act(async () => first.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await act(async () =>
      fileRow(changesList, paths[1]).dispatchEvent(
        new MouseEvent('click', { bubbles: true, ctrlKey: true }),
      ),
    )
    const openMenu = async () => {
      await act(async () => first.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
    }
    const menuButton = (label: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="menu"] button')].find(
        (button) => button.textContent === label,
      ) ?? null

    await openMenu()
    await click(menuButton('Discard · keep current side'))
    expect(useUi.getState().confirmReq?.message).toContain('2 files')
    expect(useUi.getState().confirmReq?.message).toContain(paths[0])
    expect(useUi.getState().confirmReq?.message).toContain(paths[1])
    await act(async () => useUi.getState().answerConfirm(false))
    expect(resolve).not.toHaveBeenCalled()

    await openMenu()
    await click(menuButton('Discard · keep current side'))
    await act(async () => useUi.getState().answerConfirm(true))
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(2))
    expect(resolve).toHaveBeenNthCalledWith(1, repository, paths[0], 'ours')
    expect(resolve).toHaveBeenNthCalledWith(2, repository, paths[1], 'ours')

    await openMenu()
    await click(menuButton('Remove selected files'))
    expect(remove).toHaveBeenCalledWith(repository, paths)
  })
  it('labels conflict discard as keeping the rebase target side', async () => {
    status = {
      ...blank(),
      conflicts: [{ path: 'conflict.txt', status: 'UU' }],
      operation: { kind: 'rebase', label: 'rebase', canSkip: true },
    }
    await render()
    const changesList = host.querySelectorAll('[role="listbox"]')[1]
    await act(async () =>
      fileRow(changesList, 'conflict.txt').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true }),
      ),
    )
    expect(
      [...document.querySelectorAll<HTMLButtonElement>('[role="menu"] button')].some(
        (button) => button.textContent === 'Discard · keep target branch side',
      ),
    ).toBe(true)
  })
  it('loads ordinary HEAD diff alongside conflict blocks and displays normal red/green edits', async () => {
    status = { ...blank(), conflicts: [{ path: 'conflict.txt', status: 'UU' }] }
    vi.mocked(api.gitDiffFull).mockResolvedValue({
      patch: '@@ -1 +1 @@\n-old\n+new\n',
      binary: false,
      truncated: false,
    })
    await render()
    await vi.waitFor(() =>
      expect(host.querySelector('[data-conflict-context="added"]')?.textContent).toBe('new\n'),
    )
    expect(host.querySelector('[data-conflict-context="removed"]')?.textContent).toBe('old\n')
    expect(host.textContent).toContain('normal tail')
    expect(vi.mocked(api.gitDiffFull).mock.calls.at(-1)?.slice(0, 5)).toEqual([
      repository,
      'conflict.txt',
      false,
      true,
      true,
    ])
  })
  it('retains the worktree side when the same path has both staged and unstaged changes', async () => {
    status = {
      ...blank(),
      staged: [{ path: 'same.txt', status: 'M' }],
      changes: [{ path: 'same.txt', status: 'M' }],
    }
    await render()
    const row =
      Array.from(host.querySelectorAll('section')[1].querySelectorAll('[role="option"]')).find(
        (row) => row.textContent?.includes('same.txt'),
      ) ?? null
    await click(row)
    expect(vi.mocked(api.gitDiffFull).mock.calls.at(-1)?.[2]).toBe(false)
    status = { ...status, head: 'b'.repeat(40) }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    expect(vi.mocked(api.gitDiffFull).mock.calls.at(-1)?.[2]).toBe(false)
  })
  it('restores a bounded commit draft after the page is unmounted and reopened', async () => {
    status = { ...blank(), staged: [{ path: 'new.txt', status: 'A' }] }
    await render()
    const input = host.querySelector('textarea')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
      setter?.call(input, 'Draft for the next commit')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => renderer.unmount())
    renderer = createRoot(host)
    await act(async () => renderer.render(<GitFilesPage root={repository} />))
    expect(host.querySelector('textarea')?.value).toBe('Draft for the next commit')
  })
  it('restores staged preview and conflict intent after fresh status arrives', async () => {
    gitFilesNavigation.set(repository, {
      message: 'Draft',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
      tree: false,
      search: '',
      width: 0.42,
      upper: 0.48,
      chosenPath: 'same.txt',
      chosenStaged: true,
      selection: { staged: true, paths: ['same.txt'], anchor: 'same.txt' },
      conflictIntent: ['conflict.txt'],
    })
    await act(async () => renderer.render(<GitFilesPage root={repository} />))
    status = {
      ...blank(),
      staged: [{ path: 'same.txt', status: 'M' }],
      changes: [{ path: 'same.txt', status: 'M' }],
      conflicts: [{ path: 'conflict.txt', status: 'UU' }],
    }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    expect(vi.mocked(api.gitDiffFull).mock.calls.at(-1)?.[2]).toBe(true)
    expect(host.querySelectorAll('section')[0].textContent).toContain('conflict.txt')
    expect(
      host.querySelectorAll('section')[0].querySelector('[aria-selected="true"]')?.textContent,
    ).toContain('same.txt')
    await act(async () => renderer.unmount())
    renderer = createRoot(host)
    expect(gitFilesNavigation.get(repository)?.selection?.paths).toEqual(['same.txt'])
    expect(gitFilesNavigation.get(repository)?.conflictIntent).toEqual(['conflict.txt'])
  })
  it('requires explicit confirmation before regenerating conflict markers', async () => {
    status = { ...blank(), conflicts: [{ path: 'conflict.txt', status: 'UU' }] }
    await render()
    const reset = vi.spyOn(api, 'gitConflictReset').mockResolvedValue(undefined)
    let pending: Promise<void>
    await act(async () => {
      pending = useGit.getState().resetConflict(repository, 'conflict.txt')
    })
    expect(useUi.getState().confirmReq?.message).toContain('current edits will be lost')
    expect(reset).not.toHaveBeenCalled()
    await act(async () => useUi.getState().answerConfirm(false))
    await pending!
    expect(reset).not.toHaveBeenCalled()
    await act(async () => {
      pending = useGit.getState().resetConflict(repository, 'conflict.txt')
    })
    await act(async () => useUi.getState().answerConfirm(true))
    await pending!
    expect(reset).toHaveBeenCalledWith(repository, 'conflict.txt')
  })
  it('passes the explicit sign-off option and current identity to a commit', async () => {
    status = { ...blank(), staged: [{ path: 'new.txt', status: 'A' }] }
    gitFilesNavigation.set(repository, {
      message: 'Document the change',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
      tree: false,
      search: '',
      width: 0.42,
      upper: 0.48,
    })
    const commit = vi.spyOn(api, 'gitCommit').mockResolvedValue({ output: '', historyError: null })
    await render()
    await click(
      Array.from(host.querySelectorAll('button')).find(
        (button) => button.textContent === 'Commit options',
      ) ?? null,
    )
    await click(
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent === 'Sign off',
      ) ?? null,
    )
    await click(host.querySelector('button[type="submit"]'))
    expect(useUi.getState().confirmReq).toBeNull()
    expect(commit).toHaveBeenCalledWith(
      repository,
      'Document the change',
      expect.objectContaining({
        signOff: true,
        identity: { name: 'User', email: 'user@example.test' },
      }),
    )
  })
  it.each(['', '  \t\n  '])(
    'asks before committing an empty or whitespace-only message (%j)',
    async (message) => {
      status = { ...blank(), staged: [{ path: 'new.txt', status: 'A' }] }
      gitFilesNavigation.set(repository, {
        message,
        amend: false,
        skipHooks: false,
        signOff: false,
        push: false,
        tree: false,
        search: '',
        width: 0.42,
        upper: 0.48,
      })
      const commit = vi
        .spyOn(api, 'gitCommit')
        .mockResolvedValue({ output: '', historyError: null })
      await render()

      expect(host.querySelector('textarea')?.className).toContain('placeholder:text-muted')
      const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
      expect(submit.disabled).toBe(false)
      await click(submit)
      expect(useUi.getState().confirmReq).toMatchObject({
        title: t('git.emptyCommitTitle'),
        message: t('git.emptyCommitConfirm'),
        confirmText: t('git.commit'),
      })
      expect(commit).not.toHaveBeenCalled()

      await act(async () => useUi.getState().answerConfirm(true))
      await vi.waitFor(() =>
        expect(commit).toHaveBeenCalledWith(
          repository,
          message,
          expect.objectContaining({ allowEmptyMessage: true }),
        ),
      )
    },
  )
  it('does not create an empty-message commit when its confirmation is declined', async () => {
    status = { ...blank(), staged: [{ path: 'new.txt', status: 'A' }] }
    gitFilesNavigation.set(repository, {
      message: '',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
      tree: false,
      search: '',
      width: 0.42,
      upper: 0.48,
    })
    const commit = vi.spyOn(api, 'gitCommit').mockResolvedValue({ output: '', historyError: null })
    await render()

    await click(host.querySelector('button[type="submit"]'))
    expect(useUi.getState().confirmReq?.title).toBe(t('git.emptyCommitTitle'))
    await act(async () => useUi.getState().answerConfirm(false))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(commit).not.toHaveBeenCalled()
  })
  it('defaults commit push on and remembers the explicit choice per repository', async () => {
    status = { ...blank(), staged: [{ path: 'new.txt', status: 'A' }] }
    vi.spyOn(shellApi, 'patchPreferences').mockImplementation(async (patch) =>
      normalizePreferences({ ...DEFAULT_PREFERENCES, ...patch }),
    )
    await render()

    const label = 'Push changes immediately'
    const push = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
    expect(push?.checked).toBe(true)
    await act(async () => push?.click())
    expect(push?.checked).toBe(false)
    expect(useSettings.getState().gitRepositoryViews[repository]?.pushAfterCommit).toBe(false)

    await act(async () => renderer.unmount())
    renderer = createRoot(host)
    await act(async () => renderer.render(<GitFilesPage root={repository} />))
    expect(host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)?.checked).toBe(
      false,
    )
    await click(
      [...host.querySelectorAll('button')].find(
        (button) => button.textContent === t('git.commitOptions'),
      ) ?? null,
    )
    await click(
      [...document.querySelectorAll('button')].find((button) =>
        button.textContent?.startsWith(t('git.forceCommitOption')),
      ) ?? null,
    )
    expect(host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)?.checked).toBe(true)
    expect(useSettings.getState().gitRepositoryViews[repository]?.pushAfterCommit).toBe(false)

    const otherRepository = '/test/other-repository'
    useGit.setState((state) => ({ statuses: { ...state.statuses, [otherRepository]: status } }))
    await act(async () => renderer.unmount())
    renderer = createRoot(host)
    await act(async () => renderer.render(<GitFilesPage root={otherRepository} />))
    expect(host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)?.checked).toBe(true)
  })
  it('keeps Push visible during continuation while excluding Amend styling', async () => {
    status = { ...blank(), staged: [{ path: 'new.txt', status: 'A' }] }
    await render()

    const push = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.pushAfterCommit')}"]`,
    )!
    const amend = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.amendOption')}"]`,
    )!
    const bypass = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.skipHooksOption')}"]`,
    )!
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
    const pushMarker = () => submit.querySelector('[data-git-commit-push-marker]')

    expect(push.checked).toBe(true)
    expect(submit.classList.contains('git-button-primary')).toBe(true)
    expect(pushMarker()?.classList.contains('git-commit-push-marker')).toBe(true)
    expect(pushMarker()?.classList.contains('font-bold')).toBe(true)
    expect(pushMarker()?.textContent).toBe(`(${t('git.push')})`)
    expect(submit.classList.contains('git-button-amend')).toBe(false)
    expect(submit.classList.contains('git-button-bypass')).toBe(false)

    await act(async () => amend.click())
    expect(pushMarker()?.textContent).toBe(`(${t('git.push')})`)
    expect(submit.classList.contains('git-button-amend')).toBe(true)
    expect(submit.classList.contains('git-button-bypass')).toBe(true)
    expect(bypass.checked).toBe(true)
    expect(bypass.disabled).toBe(true)

    await act(async () => bypass.click())
    expect(submit.classList.contains('git-button-amend')).toBe(true)
    expect(submit.classList.contains('git-button-bypass')).toBe(true)

    await act(async () => push.click())
    expect(pushMarker()).toBeNull()
    expect(submit.classList.contains('git-button-amend')).toBe(true)
    expect(submit.classList.contains('git-button-bypass')).toBe(true)

    await act(async () => amend.click())
    expect(pushMarker()).toBeNull()
    expect(submit.classList.contains('git-button-amend')).toBe(false)
    expect(submit.classList.contains('git-button-bypass')).toBe(false)
    expect(bypass.checked).toBe(false)

    await act(async () => bypass.click())
    expect(submit.classList.contains('git-button-bypass')).toBe(true)

    await act(async () => push.click())
    await act(async () => amend.click())
    await act(async () => {
      const current = useGit.getState().statuses[repository]!
      useGit.setState({
        statuses: {
          ...useGit.getState().statuses,
          [repository]: {
            ...current,
            operation: { kind: 'merge', label: 'merge', canSkip: false },
          },
        },
      })
    })
    expect(pushMarker()?.textContent).toBe(`(${t('git.push')})`)
    expect(push.disabled).toBe(false)
    expect(bypass.checked).toBe(true)
    expect(bypass.disabled).toBe(false)
    expect(host.textContent).not.toContain('已有提交自动跳过钩子')
    expect(submit.classList.contains('git-button-amend')).toBe(false)
    expect(submit.classList.contains('git-button-bypass')).toBe(false)
  })
  it('keeps an untracked branch mixed until push is chosen and marks a missing upstream as new', async () => {
    status = { ...blank(), branch: 'feature', staged: [{ path: 'new.txt', status: 'A' }] }
    const branches: GitBranches = {
      current: 'feature',
      detached: false,
      branches: [
        {
          name: 'feature',
          kind: 'local',
          current: true,
          upstream: '',
          sha: 'b'.repeat(40),
          time: 1,
          subject: 'feature',
        },
      ],
    }
    const refs: GitRepositoryRefs = {
      head: 'b'.repeat(40),
      current: 'feature',
      tagSnapshot: 'tags',
      defaultPushRemote: 'origin',
      remotes: [{ name: 'origin', url: '/origin.git' }],
      refs: [{ name: 'feature', kind: 'local', sha: 'b'.repeat(40), upstream: '' }],
    }
    useGit.setState({ branches: { [repository]: branches } })
    useSettings.setState({ gitRepositoryViews: {} })
    vi.spyOn(useSettings.getState(), 'patch').mockResolvedValue(true)
    gitFilesNavigation.set(repository, {
      message: 'First feature commit',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
      tree: false,
      search: '',
      width: 0.42,
      upper: 0.48,
    })
    const repositoryRefs = vi.spyOn(api, 'gitRepositoryRefs').mockResolvedValue(refs)
    const commit = vi.spyOn(api, 'gitCommit').mockResolvedValue({ output: '', historyError: null })
    const pushSelection = vi
      .spyOn(api, 'gitPushSelection')
      .mockResolvedValue({ output: '', trackingError: null })
    await render()

    const push = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.repo.firstPushTrack', { branch: 'feature' })}"]`,
    )!
    expect(push.checked).toBe(false)
    expect(push.indeterminate).toBe(true)
    expect(repositoryRefs).not.toHaveBeenCalled()

    await act(async () => push.click())
    expect(push.checked).toBe(true)
    await vi.waitFor(() => expect(repositoryRefs).toHaveBeenCalledOnce())
    const label = push.closest('label')!
    const newTarget = label.querySelector('.text-accent')!
    const newTargetMarker = label.querySelector('.text-warning')!
    expect(newTarget.textContent).toBe('origin/feature')
    expect(newTargetMarker.textContent).toBe(
      t('git.repo.newRemoteBranch', { branch: 'origin/feature' }).replace('origin/feature', ''),
    )
    expect(newTarget.classList).toContain('text-accent')
    expect(newTargetMarker.classList).toContain('text-warning')
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false)

    await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    await vi.waitFor(() => expect(pushSelection).toHaveBeenCalledOnce())
    expect(commit).toHaveBeenCalledOnce()
    expect(pushSelection.mock.calls[0]?.[1]).toMatchObject({
      remote: 'origin',
      branches: [
        {
          local: 'feature',
          remote: 'feature',
          remoteSha: null,
          track: true,
        },
      ],
    })
  })
  it('disables signing until a key is configured and keeps sign-off independent', async () => {
    status = { ...blank(), staged: [{ path: 'new.txt', status: 'A' }] }
    await render()
    await click(
      Array.from(host.querySelectorAll('button')).find(
        (button) => button.textContent === 'Commit options',
      ) ?? null,
    )
    const signing = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.startsWith('Sign commit'),
    )!
    expect(signing.disabled).toBe(true)
    expect(signing.textContent).toContain('Configure a signing key')
    expect(
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
        (button) => button.textContent === 'Sign off',
      )?.disabled,
    ).toBe(false)
  })
  it('labels rebase index stages by their actual sides and confirms before applying ours', async () => {
    status = {
      ...blank(),
      conflicts: [{ path: 'conflict.txt', status: 'UU' }],
      operation: { kind: 'rebase', label: 'rebase', canSkip: true },
      pendingMessage: 'Replay commit',
    }
    const resolve = vi.spyOn(api, 'gitResolveConflict').mockResolvedValue(undefined)
    await render()
    const target =
      Array.from(host.querySelectorAll('button')).find(
        (button) => button.textContent === 'Target branch · stage 2 (ours)',
      ) ?? null
    expect(
      Array.from(host.querySelectorAll('button')).some(
        (button) => button.textContent === 'Replayed commit · stage 3 (theirs)',
      ),
    ).toBe(true)
    await click(target)
    expect(useUi.getState().confirmReq?.message).toContain('stage 2 (ours) is the target branch')
    expect(useUi.getState().confirmReq?.message).toContain(
      'Stage 3 (theirs) is the commit being replayed',
    )
    expect(resolve).not.toHaveBeenCalled()
    await act(async () => useUi.getState().answerConfirm(true))
    expect(resolve).toHaveBeenCalledWith(repository, 'conflict.txt', 'ours', undefined)
  })
})

it('applies shift-selected delete, discard and ignore to every selected file', async () => {
  status = {
    ...blank(),
    untracked: [
      { path: 'one.txt', status: '?' },
      { path: 'two.txt', status: '?' },
      { path: 'three.txt', status: '?' },
    ],
  }
  const remove = vi.spyOn(useGit.getState(), 'removeFiles').mockResolvedValue(undefined),
    discard = vi.spyOn(useGit.getState(), 'discardFiles').mockResolvedValue(undefined),
    ignore = vi.spyOn(useGit.getState(), 'ignoreFiles').mockResolvedValue(undefined)
  await render()
  const rows = Array.from(host.querySelectorAll('[role="option"]'))
  await act(async () => rows[0].dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await act(async () =>
    rows[2].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })),
  )
  const menu = async (label: string) => {
    await act(async () => rows[1].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
    const button = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'),
    ).find((button) => button.textContent === label)!
    await click(button)
  }
  await menu('Remove selected files')
  expect(remove).toHaveBeenCalledWith(repository, ['one.txt', 'three.txt', 'two.txt'])
  await menu('Discard changes')
  expect(discard).toHaveBeenCalledWith(repository, ['one.txt', 'three.txt', 'two.txt'])
  await menu('Add to .gitignore')
  expect(ignore).toHaveBeenCalledWith(repository, ['one.txt', 'three.txt', 'two.txt'])
})

it('keeps Cmd/Ctrl+A selection within the focused staged or changed file region', async () => {
  status = {
    ...blank(),
    staged: [
      { path: 'staged-a', status: 'M' },
      { path: 'staged-b', status: 'M' },
    ],
    changes: [
      { path: 'work-a', status: 'M' },
      { path: 'work-b', status: 'M' },
    ],
  }
  await render()
  const lists = host.querySelectorAll('[role="listbox"]')
  await act(async () =>
    lists[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true }),
    ),
  )
  expect(lists[0].querySelectorAll('[aria-selected="true"]')).toHaveLength(2)
  expect(lists[1].querySelectorAll('[aria-selected="true"]')).toHaveLength(0)
  await act(async () =>
    lists[1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }),
    ),
  )
  expect(lists[1].querySelectorAll('[aria-selected="true"]')).toHaveLength(2)
  expect(lists[0].querySelectorAll('[aria-selected="true"]')).toHaveLength(0)
  const text = host.querySelector('textarea')!,
    event = new KeyboardEvent('keydown', {
      key: 'a',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    })
  await act(async () => text.dispatchEvent(event))
  expect(event.defaultPrevented).toBe(false)
})

it('replaces only the empty file/diff area and retains the same editable commit form as files appear', async () => {
  await render()
  expect(host.textContent).toContain('Nothing to commit')
  expect(host.querySelectorAll('section')).toHaveLength(0)
  const input = host.querySelector<HTMLTextAreaElement>('textarea')!
  expect(input).not.toBeNull()
  expect(host.textContent).toContain('Commit options')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
      input,
      'Keep my draft',
    )
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.textContent).toContain('Nothing to commit')
  status = { ...blank(), untracked: [{ path: 'new.txt', status: 'A' }] }
  await act(async () => useGit.setState({ statuses: { [repository]: status } }))
  expect(host.querySelector('textarea')).toBe(input)
  expect(input.value).toBe('Keep my draft')
  expect(host.querySelectorAll('section')).toHaveLength(2)
  expect(host.textContent).not.toContain('Nothing to commit')
})

it('clears only an untouched automatic operation message when reset or abort ends the operation', async () => {
  status = {
    ...blank(),
    operation: { kind: 'merge', label: 'merge', canSkip: false },
    pendingMessage: 'Merge auto message',
  }
  await render()
  expect(host.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('Merge auto message')
  status = blank()
  await render()
  expect(host.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('')
})
it('preserves an edited commit draft after the operation ends', async () => {
  status = {
    ...blank(),
    operation: { kind: 'merge', label: 'merge', canSkip: false },
    pendingMessage: 'Merge auto message',
  }
  await render()
  const field = host.querySelector<HTMLTextAreaElement>('textarea')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
      field,
      'User draft',
    )
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  status = blank()
  await render()
  expect(field.value).toBe('User draft')
})
it('discards restored automatic operation text after an operation ended while the view was closed', async () => {
  gitFilesNavigation.set(repository, {
    message: 'Old merge',
    operationMessage: 'Old merge',
    amend: false,
    skipHooks: false,
    signOff: false,
    push: false,
    tree: false,
    search: '',
    width: 40,
    upper: 70,
  })
  await render()
  expect(host.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('')
})

it.each(['commit', 'push', 'forcePush'] as const)(
  'replays only the confirmed %s with its original snapshot',
  async (kind) => {
    useGit.setState({ statuses: { [repository]: blank() } })
    const blocked = {
      code: 'git.graphChanged',
      params: { failedHook: 'true', retrySnapshot: 'snapshot' },
    }
    const call =
      kind === 'commit'
        ? vi
            .spyOn(api, 'gitCommit')
            .mockRejectedValueOnce(blocked)
            .mockResolvedValue({ output: '', historyError: null })
        : vi
            .spyOn(api, kind === 'push' ? 'gitPush' : 'gitForcePush')
            .mockRejectedValueOnce(blocked)
            .mockResolvedValue('')
    const git = useGit.getState()
    try {
      if (kind === 'commit') await git.commit(repository, 'message', { signOff: true })
      else await git[kind](repository)
      expect(call).toHaveBeenCalledOnce()
      expect(await useUi.getState().gitFailure?.retryHookFailure?.()).toBe(true)
      if (kind === 'commit')
        expect(call).toHaveBeenLastCalledWith(
          repository,
          'message',
          expect.objectContaining({ skipHooks: true, signOff: true, retrySnapshot: 'snapshot' }),
        )
      else expect(call).toHaveBeenLastCalledWith(repository, 'snapshot')
    } finally {
      useUi.getState().closeGitFailure()
    }
  },
)

it.each(['unified', 'split'] as const)(
  'refreshes conflict readiness and index status in %s view',
  async (diffView) => {
    gitFilesNavigation.set(repository, {
      message: '',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: true,
      tree: false,
      search: '',
      width: 0.42,
      upper: 0.48,
      diffView,
    })
    status = {
      ...blank(),
      operation: { kind: 'cherry-pick', label: 'cherry-pick', canSkip: true },
      pendingMessage: 'pick',
      conflicts: [{ path: 'file.txt', status: 'UU' }],
    }
    await render()
    const content = 'externally resolved content\n'
    vi.mocked(api.gitConflictPreview).mockResolvedValue({
      fingerprint: 'edited',
      blocks: [],
      trailing: content,
      truncated: false,
    })
    const snapshot = useGit.getState().statuses[repository]
    await act(async () => useTabs.getState().bump(repository))
    expect(useGit.getState().statuses[repository]).toBe(snapshot)
    expect(host.textContent).toContain(t('冲突内容已处理，待标记已解决'))
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit.disabled).toBe(true)
    const mark = vi.spyOn(api, 'gitMarkResolved').mockImplementation(async () => {
      status = { ...status, conflicts: [], staged: [{ path: 'file.txt', status: 'M' }] }
    })
    const button = [...host.querySelectorAll('button')].find(
      (item) => item.textContent === t('git.markResolved'),
    )!
    await click(button)
    expect(mark).toHaveBeenCalledWith(repository, ['file.txt'])
    expect(host.textContent).not.toContain(t('冲突内容已处理，待标记已解决'))
    expect(host.querySelector('.git-file-status')?.textContent).toBe('M')
    expect(submit.disabled).toBe(false)
    expect(useGit.getState().statuses[repository].conflicts).toEqual([])
  },
)

it.each(
  (['merge', 'cherry-pick', 'rebase', 'revert', 'am'] as const).flatMap((kind) =>
    [true, false].map((bypassHooks) => [kind, bypassHooks] as const),
  ),
)(
  'allows options during %s with bypass=%s, forwards them on continue, and pushes only after completion',
  async (kind, bypassHooks) => {
    status = {
      ...blank(),
      operation: { kind, label: kind, canSkip: kind !== 'merge' },
      pendingMessage: 'continued message',
      conflicts: [{ path: 'file.txt', status: 'UU' }],
    }
    vi.mocked(api.gitSigningConfig).mockResolvedValue({
      format: 'ssh',
      key: 'key',
      program: '',
      ready: true,
    })
    const push = vi.spyOn(useGit.getState(), 'push').mockResolvedValue(undefined)
    const force = vi.spyOn(useGit.getState(), 'forcePush').mockResolvedValue(true)
    let completed = false
    const continued = vi
      .spyOn(useGit.getState(), 'continueOperation')
      .mockImplementation(async () => {
        status = { ...status, conflicts: [], operation: completed ? null : status.operation }
        useGit.setState({ statuses: { [repository]: status } })
        return true
      })
    vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
    await render()
    const bypass = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.skipHooksOption')}"]`,
    )!
    const pushChoice = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.pushAfterCommit')}"]`,
    )!
    expect(bypass.checked).toBe(true)
    expect(bypass.disabled).toBe(false)
    expect(host.textContent).not.toContain('已有提交自动跳过钩子')
    expect(pushChoice.disabled).toBe(false)
    await click(
      [...host.querySelectorAll('button')].find(
        (item) => item.textContent?.trim() === t('git.commitOptions'),
      )!,
    )
    const hookOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'),
    ].find((item) => item.textContent?.includes(t('git.skipHooksOption')))!
    expect(hookOption.disabled).toBe(false)
    if (!bypassHooks) {
      await click(hookOption)
      expect(bypass.checked).toBe(false)
      await click(
        [...host.querySelectorAll('button')].find(
          (item) => item.textContent?.trim() === t('git.commitOptions'),
        )!,
      )
    }
    for (const label of ['git.signCommit', 'git.signOffOption', 'git.forceCommitOption'] as const) {
      const option = [...document.querySelectorAll<HTMLButtonElement>('[role="menu"] button')].find(
        (item) => item.textContent?.includes(t(label)),
      )
      expect(option, label).toBeDefined()
      expect(option!.disabled).toBe(false)
      await click(option!)
      if (label !== 'git.forceCommitOption')
        await click(
          [...host.querySelectorAll('button')].find(
            (item) => item.textContent?.trim() === t('git.commitOptions'),
          )!,
        )
    }
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit.disabled).toBe(true)
    status = { ...status, conflicts: [], staged: [{ path: 'file.txt', status: 'M' }] }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    await click(submit)
    expect(continued).toHaveBeenLastCalledWith(repository, 'continued message', {
      bypassHooks,
      sign: true,
      signOff: true,
    })
    expect(force).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(host.querySelector<HTMLInputElement>('textarea')!.value).toBe('continued message')
    completed = true
    await click(submit)
    expect(force).toHaveBeenCalledOnce()
    expect(push).not.toHaveBeenCalled()
  },
)

it.each(['merge', 'cherry-pick', 'rebase', 'revert', 'am'] as const)(
  'refreshes externally staged and completed %s state without modifying the index',
  async (kind) => {
    status = {
      ...blank(),
      operation: { kind, label: kind, canSkip: kind !== 'merge' },
      pendingMessage: 'operation message',
      conflicts: [{ path: 'file.txt', status: 'UU' }],
    }
    const mark = vi.spyOn(api, 'gitMarkResolved').mockResolvedValue(undefined)
    await render()
    status = { ...status, conflicts: [], staged: [{ path: 'file.txt', status: 'M' }] }
    await act(async () => useGit.getState().refresh(repository, true))
    expect(host.querySelector('.git-file-status')?.textContent).toBe('M')
    expect(host.textContent).not.toContain(t('git.pendingConflict'))
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false)
    status = { ...status, operation: null, pendingMessage: '', staged: [], head: 'b'.repeat(40) }
    await act(async () => useGit.getState().refresh(repository, true))
    expect(host.querySelector('.git-file-status')).toBeNull()
    expect(host.querySelector('textarea')!.value).toBe('')
    expect(mark).not.toHaveBeenCalled()
    expect(api.gitStage).not.toHaveBeenCalled()
  },
)

it.each(['unified', 'split'] as const)(
  'clears outdated hunk actions after a failed same-file refresh in %s view',
  async (diffView) => {
    gitFilesNavigation.set(repository, {
      message: '',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: true,
      tree: false,
      search: '',
      width: 0.42,
      upper: 0.48,
      diffView,
    })
    status = { ...blank(), changes: [{ path: 'file.txt', status: 'M' }] }
    await render()
    expect(host.querySelector('[data-diff-header]')).not.toBeNull()
    expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe('new')
    vi.mocked(api.gitDiffFull).mockRejectedValueOnce(new Error('read failed'))
    await act(async () => useTabs.getState().bump(repository))
    expect(host.querySelector('[data-diff-header]')).toBeNull()
    expect(host.querySelector('[data-diff-text]')).toBeNull()
    vi.mocked(api.gitDiffFull).mockResolvedValueOnce({
      patch: '@@ -1 +1 @@\n-old\n+fresh\n',
      binary: false,
      truncated: false,
    })
    await act(async () => useTabs.getState().bump(repository))
    expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe('fresh')
    expect(host.querySelector('[data-diff-header]')).not.toBeNull()
  },
)

it('defaults to block resolution, keeps file controls separate and switches back after staging', async () => {
  gitFilesNavigation.set(repository, {
    ...gitFilesNavigation.get(repository),
    diffView: 'split',
  } as NonNullable<ReturnType<typeof gitFilesNavigation.get>>)
  status = { ...blank(), conflicts: [{ path: 'file.txt', status: 'UU' }] }
  const initial = await api.gitConflictPreview(repository, 'file.txt', 'fixture')
  vi.mocked(api.gitConflictPreview).mockClear()
  const resolve = vi
    .spyOn(api, 'gitResolveConflict')
    .mockImplementation(async (_root, _file, _choice, region) => {
      expect(region).toEqual({ id: 'block', fingerprint: 'current' })
      status = { ...status, conflicts: [], staged: [{ path: 'file.txt', status: 'M' }] }
    })
  await render()
  await vi.waitFor(() => expect(host.querySelector('[data-conflict-block]')).not.toBeNull())
  const fileActions = host.querySelector('.conflict-actions:not([data-conflict-block])')!
  const buttons = [...fileActions.querySelectorAll('button')]
  expect(buttons.map((button) => button.textContent)).toEqual([
    t('git.resolveCurrent'),
    t('git.resolveIncoming'),
    t('git.resolveBoth'),
    t('git.markResolved'),
  ])
  expect(buttons[3].classList.contains('text-danger')).toBe(true)
  expect(buttons[3].classList.contains('ml-auto')).toBe(true)
  expect(buttons[3].disabled).toBe(true)
  await click(host.querySelector('[data-conflict-block] button:last-child'))
  expect(resolve).toHaveBeenCalledWith(repository, 'file.txt', 'both', {
    id: initial.blocks[0].id,
    fingerprint: initial.fingerprint,
  })
  expect(host.querySelector('[data-conflict-block]')).toBeNull()
  expect(useGit.getState().statuses[repository].conflicts).toEqual([])
  expect(host.querySelector(`button[aria-label="${t('diff.view')}"]`)?.textContent).toContain(
    t('diff.split'),
  )
})

it('keeps file-level resolution available if the conflict block preview is unreadable', async () => {
  status = { ...blank(), conflicts: [{ path: 'file.txt', status: 'UU' }] }
  vi.mocked(api.gitConflictPreview).mockRejectedValue(new Error('malformed markers'))
  await render()
  await vi.waitFor(() => {
    const button = host.querySelector<HTMLButtonElement>('.conflict-actions button')
    expect(button?.disabled).toBe(false)
    const warning = [...host.querySelectorAll('p.text-danger')].find(
      (element) => element.textContent === t('diff.previewSkipped'),
    )
    expect(warning).toBeDefined()
  })
})

it('ignores a late conflict preview after an external index resolution refresh', async () => {
  status = { ...blank(), conflicts: [{ path: 'file.txt', status: 'UU' }] }
  let finish!: (value: Awaited<ReturnType<typeof api.gitConflictPreview>>) => void
  vi.mocked(api.gitConflictPreview).mockImplementation(
    () => new Promise((resolve) => (finish = resolve)),
  )
  await render()
  status = { ...status, conflicts: [], staged: [{ path: 'file.txt', status: 'M' }] }
  await act(async () => useGit.getState().refresh(repository, true))
  await act(async () =>
    finish({ fingerprint: 'old', blocks: [], trailing: 'old content', truncated: false }),
  )
  expect(host.textContent).not.toContain(t('冲突内容已处理，待标记已解决'))
  expect(host.querySelector('.git-file-status')?.textContent).toBe('M')
  expect(api.gitCancelRead).toHaveBeenCalledWith(expect.stringContaining('conflict-preview:'))
})

it('asks for a first-push target after rebase restores a branch that had no upstream', async () => {
  status = {
    ...blank(),
    branch: '(detached)',
    operation: { kind: 'rebase', label: 'rebase', canSkip: true },
    pendingMessage: 'rebase message',
    staged: [{ path: 'file.txt', status: 'M' }],
  }
  const push = vi.spyOn(useGit.getState(), 'push').mockResolvedValue(undefined)
  const force = vi.spyOn(useGit.getState(), 'forcePush').mockResolvedValue(true)
  const selection = vi
    .spyOn(api, 'gitPushSelection')
    .mockResolvedValue({ output: '', trackingError: null })
  vi.spyOn(useGit.getState(), 'continueOperation').mockImplementation(async () => {
    status = { ...blank() }
    useGit.setState({
      statuses: { [repository]: status },
      branches: {
        [repository]: {
          current: 'main',
          detached: false,
          branches: [
            {
              name: 'main',
              kind: 'local',
              current: true,
              upstream: '',
              sha: status.head,
              time: 1,
              subject: 'tip',
            },
          ],
        },
      },
    })
    return true
  })
  const choosePush = vi.fn()
  window.addEventListener('gitgt:git-action', choosePush)
  try {
    await render()
    await click(host.querySelector('button[type="submit"]'))
    expect(choosePush).toHaveBeenCalledOnce()
    expect((choosePush.mock.calls[0][0] as CustomEvent).detail).toBe('push')
    expect(push).not.toHaveBeenCalled()
    expect(force).not.toHaveBeenCalled()
    expect(selection).not.toHaveBeenCalled()
  } finally {
    window.removeEventListener('gitgt:git-action', choosePush)
  }
})

it.each(['merge', 'cherry-pick', 'rebase', 'revert', 'am'] as const)(
  'retains an explicit bypass opt-out for %s across refresh and view restoration without changing new-commit defaults',
  async (kind) => {
    status = {
      ...blank(),
      operation: { kind, label: kind, canSkip: kind !== 'merge' },
      pendingMessage: 'operation message',
    }
    await render()
    const checkbox = () =>
      host.querySelector<HTMLInputElement>(`input[aria-label="${t('git.skipHooksOption')}"]`)!
    expect(checkbox().checked).toBe(true)
    await click(checkbox())
    expect(checkbox().checked).toBe(false)
    status = {
      ...status,
      pendingMessage: 'next paused commit',
      staged: [{ path: 'file.txt', status: 'M' }],
    }
    await act(async () => useGit.getState().refresh(repository, true))
    expect(checkbox().checked).toBe(false)
    await act(async () => renderer.unmount())
    renderer = createRoot(host)
    await act(async () => renderer.render(<GitFilesPage root={repository} />))
    expect(checkbox().checked).toBe(false)
    status = { ...blank(), staged: [{ path: 'file.txt', status: 'M' }] }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    expect(checkbox().checked).toBe(false)
    status = {
      ...status,
      operation: { kind, label: kind, canSkip: kind !== 'merge' },
      pendingMessage: 'new operation',
    }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    expect(checkbox().checked).toBe(true)
  },
)
