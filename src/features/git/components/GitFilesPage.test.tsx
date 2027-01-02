import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GitFilesPage } from './GitFilesPage'
import { locateAiFile } from '../../ai/entry'
import { installTooltips } from '../../../shared/tooltip'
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
import { editorApi } from '../lib/editorApi'
import { editorOpenEvent } from '../lib/worktreeEditor'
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
  vi.spyOn(api, 'gitDiscardSnapshot').mockResolvedValue('snapshot')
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
    // A state update can copy a spy onto a newer Zustand snapshot. Restore the
    // real actions before each case, even when a previous test mocked a drag.
    ...useGit.getInitialState(),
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
    encoding: 'UTF-8',
    eol: 'LF',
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
  useSettings.setState({ gitRepositoryViews: {}, builtinTextEditor: false })
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useUi.getState().clearTransient()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it.each(['A', 'C', 'R'])(
  'never duplicates an edited %s destination during queued index changes',
  async (kind) => {
    const path = 'new.ts'
    const target = { path, status: kind, originalPath: kind === 'A' ? null : 'old.ts' }
    const changed = { path, status: 'M' }
    const before = { ...blank(), staged: [target], changes: [changed] }
    useGit.setState({ statuses: { [repository]: before } })
    const unstage = vi.spyOn(api, 'gitUnstage').mockResolvedValue(undefined)
    const pending = useGit.getState().stage(repository, [path], [changed])
    const staged = useGit.getState().statuses[repository].staged
    const queued = useGit.getState().unstage(repository, [path], staged)
    const shown = useGit.getState().statuses[repository]
    await Promise.all([pending, queued])
    expect(staged).toEqual([target])
    expect(unstage).toHaveBeenCalledWith(repository, [path], [target])
    expect(shown.untracked).toEqual([{ path, status: '?' }])
    expect(shown.changes).toEqual(kind === 'R' ? [{ path: 'old.ts', status: 'D' }] : [])
    expect(useGit.getState().isIndexPending(repository)).toBe(false)
    expect(useGit.getState().statuses[repository]).toEqual(status)
  },
)

it.each(['M', 'D'])(
  'restores untracked destinations only when still present on disk (%s)',
  async (work) => {
    const staged = [
      { path: 'a', status: 'A' },
      { path: 'c', status: 'C', originalPath: 'base' },
      { path: 'r', status: 'R', originalPath: 'original' },
    ]
    const paths = staged.map(({ path }) => path)
    const other = { path: 'base', status: 'M' }
    const before = {
      ...blank(),
      staged: [...staged, other],
      changes: [other, ...paths.map((path) => ({ path, status: work }))],
    }
    useGit.setState({ statuses: { [repository]: before } })
    vi.spyOn(api, 'gitUnstage').mockResolvedValue(undefined)
    const pending = useGit.getState().unstage(repository, paths, staged)
    const shown = useGit.getState().statuses[repository]
    await pending
    expect(shown.staged).toEqual([other])
    expect(shown.changes).toEqual([other, { path: 'original', status: 'D' }])
    expect(shown.untracked.map(({ path }) => path)).toEqual(work === 'M' ? paths : [])
  },
)

async function render() {
  useGit.setState({ statuses: { [repository]: status } })
  await act(async () => renderer.render(<GitFilesPage root={repository} />))
}
async function filterStatusFiles(value: string) {
  const filter = host.querySelector<HTMLInputElement>(`[aria-label="${t('git.filterFiles')}"]`)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(filter, value)
    filter.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it.each(['staged', 'changes', 'untracked', 'conflicts'] as const)(
  'limits preview and hunk actions to matching %s files after filtering, refreshing and remounting',
  async (section) => {
    const hidden = { path: 'earlier.ts', status: 'M' }
    const match = {
      path: 'src/file10.ts',
      status: section === 'untracked' ? '?' : section === 'conflicts' ? 'UU' : 'M',
    }
    status =
      section === 'conflicts'
        ? { ...blank(), conflicts: [{ ...hidden, status: 'UU' }] }
        : { ...blank(), changes: [hidden] }
    status[section].push(match)
    await render()
    const reads = vi.mocked(api.gitDiffFull).mock.calls
    expect(reads.at(-1)?.[1]).toBe(hidden.path)
    await filterStatusFiles('FILE10')
    expect(reads.at(-1)?.slice(1, 4)).toEqual([
      match.path,
      section === 'staged',
      section === 'conflicts',
    ])
    await filterStatusFiles('missing')
    expect(host.textContent).not.toContain(t('git.selectFile'))
    expect(host.textContent).toContain(t('git.noMatchingFiles'))
    expect(host.querySelector('[data-conflict-context]')).toBeNull()
    const marker = reads.length
    await filterStatusFiles('file10')
    await act(async () => renderer.unmount())
    renderer = createRoot(host)
    const prior = gitFilesNavigation.get(repository)!
    gitFilesNavigation.set(repository, { ...prior, chosenPath: hidden.path, chosenStaged: false })
    await render()
    await act(async () =>
      useGit.setState({ statuses: { [repository]: { ...status, head: 'b'.repeat(40) } } }),
    )
    expect(reads.length).toBeGreaterThan(marker)
    expect([...new Set(reads.slice(marker).map((call) => call[1]))]).toEqual([match.path])
    await act(async () =>
      useGit.setState({ statuses: { [repository]: { ...blank(), changes: [hidden] } } }),
    )
    expect(host.textContent).toContain(t('git.noMatchingFiles'))
    expect(reads.at(-1)?.[1]).toBe(match.path)
  },
)

it.each([true, false])(
  'prefers the still-selected side of a partially staged file when the preview is filtered out (staged %s)',
  async (staged) => {
    const files = ['before.ts', 'keep.ts', 'after.ts'].map((path) => ({ path, status: 'M' }))
    status = { ...blank(), changes: files, staged: [...files].reverse() }
    gitFilesNavigation.set(repository, {
      message: '',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
      search: '',
      width: 0.42,
      upper: 0.48,
      chosenPath: 'before.ts',
      chosenStaged: staged,
      selection: { staged, paths: ['keep.ts', 'before.ts'], anchor: 'keep.ts' },
    })
    await render()
    for (const term of ['after', 'keep', 'no-match', 'keep']) {
      await filterStatusFiles(term)
      if (term === 'keep') {
        expect(vi.mocked(api.gitDiffFull).mock.calls.at(-1)?.slice(1, 3)).toEqual([
          'keep.ts',
          staged,
        ])
        expect(
          host.querySelectorAll('section')[staged ? 0 : 1].querySelector('[aria-selected="true"]')
            ?.textContent,
        ).toContain('keep.ts')
      }
    }
  },
)

it('cancels the old preview and ignores its late patch after a file filter changes', async () => {
  status = {
    ...blank(),
    changes: [
      { path: 'hidden.ts', status: 'M' },
      { path: 'visible.ts', status: 'M' },
    ],
  }
  let finish!: (result: Awaited<ReturnType<typeof api.gitDiffFull>>) => void
  const diff = vi.mocked(api.gitDiffFull).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await render()
  const id = diff.mock.calls[0][5]
  await filterStatusFiles('visible')
  expect(api.gitCancelRead).toHaveBeenCalledWith(id)
  expect(diff.mock.calls.at(-1)?.[1]).toBe('visible.ts')
  await act(async () =>
    finish({ patch: '@@ -1 +1 @@\n-old\n+stale-content\n', binary: false, truncated: false }),
  )
  expect(host.textContent).not.toContain('stale-content')
  expect(host.textContent).toContain('visible')
})

it.each(['visible', 'no-match'])(
  'shows the whole commit scope when a %s filter hides staged files',
  async (term) => {
    status = {
      ...blank(),
      staged: [
        { path: 'visible.ts', status: 'M' },
        { path: 'hidden.ts', status: 'A' },
      ],
    }
    await render()
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
    const initial = submit.textContent
    await filterStatusFiles(term)
    expect(submit.textContent).toContain('(2)')
    expect(submit.title).toBe(
      t('git.filteredCommitScope', { count: 2, hidden: term === 'visible' ? 1 : 2 }),
    )
    expect(submit.disabled).toBe(false)
    await filterStatusFiles('.ts')
    expect(submit.textContent).toBe(initial)
    expect(submit.title).toBe('')
  },
)

async function click(element: Element | null) {
  expect(element).not.toBeNull()
  await act(async () => element?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
}
function pointer(source: Element, type: string, clientY: number, pointerId = 1) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    buttons: type === 'pointerup' ? 0 : 1,
    clientY,
  })
  Object.assign(event, { pointerId, isPrimary: true })
  source.dispatchEvent(event)
}

async function dragRow(source: Element, target: Element, cancel?: string, count = 1) {
  const previous = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => target })
  try {
    await act(async () => {
      pointer(source, 'pointerdown', 10)
      // The row's mousedown focuses it after the pointerdown handler armed the drag.
      source.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, buttons: 1 }))
      if (cancel !== 'fast') pointer(source, 'pointermove', 100)
      const badge = document.querySelector('[data-drag-count]')
      if (count > 1) expect(badge?.getAttribute('data-drag-count')).toBe(String(count))
      else expect(badge).toBeNull()
      if (cancel === 'Escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      if (cancel === 'pointercancel') pointer(source, 'pointercancel', 100)
      if (cancel === 'blur') window.dispatchEvent(new Event('blur'))
      pointer(source, 'pointerup', 100)
    })
    expect(host.querySelector('[data-index-drop]')).toBeNull()
    expect(document.querySelector('[data-drag-count]')).toBeNull()
  } finally {
    if (previous) Object.defineProperty(document, 'elementFromPoint', previous)
    else Reflect.deleteProperty(document, 'elementFromPoint')
  }
}
function fileRow(list: Element, path: string) {
  return [...list.querySelectorAll<HTMLElement>('[role="option"]')].find((row) =>
    row.textContent?.includes(path),
  )!
}
const statusListProps = () => ({
  root: repository,
  selected: new Set<string>(),
  conflicts: new Set<string>(),
  staged: false,
  disabled: false,
  onSelect: vi.fn(),
  onToggle: vi.fn(),
  onSelectAll: vi.fn(),
  onMenu: vi.fn(),
  onTransfer: vi.fn(),
})
describe('Git file status workflow', () => {
  it.each([true, false])(
    'keeps editor opt-in separate from staged=%s checkboxes',
    async (staged) => {
      const props = { ...statusListProps(), staged }
      const file = { path: 'notes.txt', status: 'M' }
      const dispatch = vi.spyOn(window, 'dispatchEvent')
      await act(async () => renderer.render(<GitStatusFiles {...props} files={[file]} />))
      const row = host.querySelector<HTMLElement>('[role="option"]')!
      const double = (ctrlKey = false) =>
        act(async () => row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, ctrlKey })))
      await double()
      expect(props.onToggle).toHaveBeenCalledWith(file)
      expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: editorOpenEvent }))
      await act(async () => useSettings.setState({ builtinTextEditor: true }))
      await double(true)
      expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: editorOpenEvent }))
      await double()
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: editorOpenEvent,
          detail: { root: repository, rel: file.path },
        }),
      )
      expect(props.onToggle).toHaveBeenCalledTimes(1)
      await click(row.querySelector<HTMLInputElement>('input')!)
      expect(props.onToggle).toHaveBeenCalledTimes(2)
    },
  )

  it.each([true, false])(
    'inspects just the clicked file when the editor is enabled (staged=%s)',
    async (staged) => {
      const inspect = vi.spyOn(editorApi, 'inspect').mockResolvedValue('editor.binary')
      const files = Array.from({ length: 120 }, (_, i) => ({
        path: 'file-' + i + '.txt',
        status: 'M',
      }))
      status = { ...blank(), [staged ? 'staged' : 'changes']: files }
      await render()
      const file = host.querySelector<HTMLElement>('[role="option"]')!
      const context = () =>
        act(async () => file.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
      const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menu"] button')]
      const label = t(staged ? '编辑工作区文件' : '打开编辑')
      await context()
      expect(items().some((item) => item.textContent?.includes(label))).toBe(false)
      expect(inspect).not.toHaveBeenCalled()
      await act(async () => useSettings.setState({ builtinTextEditor: true }))
      expect(inspect).toHaveBeenCalledTimes(1)
      expect(inspect).toHaveBeenCalledWith(repository, file.title, expect.any(AbortSignal))
      const index = items().findIndex((item) => item.textContent?.trim() === t('git.openWith'))
      const edit = items()[index - 1]
      expect(edit.textContent).toContain(label)
      expect(edit.disabled).toBe(true)
      expect(edit.title).toBe(t('不支持编辑二进制文件'))
    },
  )

  it.each([true, false])(
    'offers an explicit project chooser on clean=%s without scanning files',
    async (clean) => {
      if (!clean) status = { ...blank(), untracked: [{ path: 'test.txt', status: '?' }] }
      const dispatch = vi.spyOn(window, 'dispatchEvent')
      const inspect = vi.spyOn(editorApi, 'inspect').mockResolvedValue(null)
      await render()
      const chooser = () =>
        [...host.querySelectorAll('button')].find((item) => item.textContent === t('编辑项目文件'))
      expect(chooser()).toBeUndefined()
      const compare = () => host.querySelector('button[aria-label="' + t('手动文本对比') + '"]')
      expect(compare()).toBeNull()
      await act(async () => useSettings.setState({ builtinTextEditor: true }))
      const manual = host.querySelector('button[aria-label="' + t('手动文本对比') + '"]')
      expect(manual).not.toBeNull()
      if (!clean)
        expect(manual?.previousElementSibling?.getAttribute('aria-label')).toBe(
          t('git.filterFiles'),
        )
      expect(chooser()?.querySelector('svg')).toBeTruthy()
      expect(chooser()?.previousElementSibling).toBe(manual)
      await click(chooser()!)
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: editorOpenEvent,
          detail: { root: repository, rel: undefined },
        }),
      )
      expect(inspect).not.toHaveBeenCalled()
    },
  )

  it('compares images directly across conflict, staged and working selections and refreshes', async () => {
    await import('./GitImagePreview')
    const compare = vi.spyOn(api, 'gitImageComparison').mockResolvedValue({
      mime: 'image/png',
      before: { data: null, skipped: true },
      after: { data: null, skipped: false },
    })
    status = {
      ...blank(),
      conflicts: [{ path: 'conflict.svg', status: 'UU' }],
      staged: [{ path: 'new.webp', originalPath: 'old.webp', status: 'R' }],
      changes: [
        { path: 'deleted.PNG', status: 'D' },
        { path: 'notes.txt', status: 'M' },
      ],
    }
    await render()
    await vi.waitFor(() => expect(host.textContent).toContain(t('diff.previewSkipped')))
    expect(api.gitConflictPreview).toHaveBeenCalledWith(
      repository,
      'conflict.svg',
      expect.any(String),
    )
    const [staged, changes] = host.querySelectorAll('[role="listbox"]')
    await click(fileRow(staged, 'new.webp'))
    await click(fileRow(changes, 'deleted.PNG'))
    await act(async () => useTabs.getState().bump(repository))
    expect(compare.mock.calls.map((call) => call.slice(2, 6))).toEqual([
      ['conflict.svg', null, null, false],
      ['new.webp', null, null, true],
      ['deleted.PNG', null, null, false],
      ['deleted.PNG', null, null, false],
    ])
    expect(api.gitDiffFull).not.toHaveBeenCalled()
    await click(fileRow(changes, 'notes.txt'))
    expect(api.gitDiffFull).toHaveBeenCalledOnce()
    expect(vi.mocked(api.gitDiffFull).mock.calls[0][1]).toBe('notes.txt')
    expect(api.gitCancelRead).toHaveBeenCalledWith(compare.mock.calls.at(-1)![1])
  })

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

  it('keeps restored file rows aligned when the viewport clamps or a new revision replaces the list', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120)
    const files = Array.from({ length: 100 }, (_, index) => ({
      path: `file-${index}.ts`,
      status: 'M',
    }))
    const props = statusListProps()
    await act(async () =>
      renderer.render(<GitStatusFiles {...props} files={files} initialScrollTop={1403} />),
    )
    const list = host.querySelector<HTMLElement>('[role="listbox"]')!
    expect(list.scrollTop).toBe(1403)
    expect(fileRow(list, 'file-50.ts').style.height).toBe('28px')
    expect(list.querySelector<HTMLElement>('[role="option"]')?.parentElement?.style.top).toBe(
      '1176px',
    )
    await act(async () => {
      // The WebView can clamp the scroll position before delivering its next scroll event.
      list.scrollTop = 0
      renderer.render(
        <GitStatusFiles {...props} files={files.slice(0, 3)} initialScrollTop={1403} />,
      )
    })
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(3)
    const history = (revision: string) => (
      <GitGraphFiles files={files} selected="" onSelect={vi.fn()} revision={revision} />
    )
    await act(async () => renderer.render(history('first')))
    const historyList = host.querySelector<HTMLElement>('[role="list"]')!
    await act(async () => {
      historyList.scrollTop = 1200
      historyList.dispatchEvent(new Event('scroll'))
    })
    expect(historyList.querySelector('[title="file-50.ts"]')).not.toBeNull()
    await act(async () => renderer.render(history('second')))
    expect(historyList.scrollTop).toBe(0)
    expect(historyList.querySelector<HTMLElement>('[role="listitem"]')?.title).toBe('file-0.ts')
    expect(historyList.querySelector<HTMLElement>('[role="listitem"]')?.style.height).toBe('24px')
  })

  it('aligns the root tree marker with the row checkbox and reserves scroll width only in tree mode', async () => {
    const files = [
      { path: 'root/nested/file.ts', status: 'M' },
      { path: 'root-file.ts', status: 'A' },
    ]
    const props = { files, ...statusListProps() }
    await act(async () => renderer.render(<GitStatusFiles {...props} mode="tree" />))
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
    await act(async () => renderer.render(<GitStatusFiles {...props} />))
    expect(
      host.querySelector('[role="listbox"]')?.firstElementChild?.getAttribute('style'),
    ).not.toContain('min-width:')
  })

  it.each(['history', 'status'])(
    'keeps same-path folders and files independent in %s',
    async (view) => {
      const files = [
        { path: 'src', status: 'D' },
        { path: 'src/index.ts', status: 'A' },
      ]
      const props = statusListProps()
      props.selected.add('src')
      await act(async () =>
        renderer.render(
          view === 'history' ? (
            <GitGraphFiles files={files} mode="tree" selected="src" onSelect={props.onSelect} />
          ) : (
            <GitStatusFiles {...props} files={files} mode="tree" />
          ),
        ),
      )
      const folder = host.querySelector<HTMLElement>('[title="src"][aria-expanded]')!
      const file = host.querySelector<HTMLElement>('[title="src"][aria-selected="true"]')!
      const child = () => host.querySelector('[title="src/index.ts"]')
      expect(folder.classList).not.toContain('bg-row-selected')
      expect(file.classList).toContain('bg-row-selected')
      expect(child()).not.toBeNull()
      for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowRight']) {
        await act(async () =>
          folder.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
        )
        expect(Boolean(child())).toBe(key === 'ArrowRight')
      }
      if (view === 'status') {
        for (const control of file.querySelectorAll('input,button')) {
          const event = new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
          })
          await act(async () => control.dispatchEvent(event))
          expect(event.defaultPrevented).toBe(false)
        }
      }
      await click(folder)
      expect(child()).toBeNull()
      expect(props.onSelect).not.toHaveBeenCalled()
      await click(file)
      expect(props.onSelect.mock.calls[0][0]).toEqual(view === 'history' ? 'src' : files[0])
      await click(folder)
      await click(child())
      expect(props.onSelect.mock.calls[1][0]).toEqual(
        view === 'history' ? 'src/index.ts' : files[1],
      )
    },
  )

  it('stages and unstages files by dragging them between the two status lists', async () => {
    status = {
      ...blank(),
      staged: [{ path: 'already-staged.txt', status: 'M' }],
      untracked: [{ path: 'new-file.txt', status: '?' }],
    }
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(true)
    const unstage = vi.spyOn(useGit.getState(), 'unstage').mockResolvedValue(true)
    await render()
    const [stagedList, changesList] = host.querySelectorAll('[role="listbox"]')
    const source = fileRow(changesList, 'new-file.txt')
    await dragRow(source.querySelector('.git-file-name')!, stagedList)
    expect(stage).toHaveBeenCalledWith(repository, ['new-file.txt'], status.untracked)
    await dragRow(
      fileRow(stagedList, 'already-staged.txt'),
      changesList.closest('section')!.firstElementChild!,
      'fast',
    )
    expect(unstage).toHaveBeenCalledWith(repository, ['already-staged.txt'], status.staged)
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
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(true)
    await render()
    const [stagedList, changesList] = host.querySelectorAll('[role="listbox"]')
    const rows = changesList.querySelectorAll<HTMLElement>('[role="option"]')
    await act(async () => rows[0].dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await act(async () =>
      rows[2].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })),
    )
    rows[2].focus()
    expect(document.activeElement).toBe(rows[2])
    await dragRow(rows[1], stagedList, undefined, 3)
    expect(document.activeElement).toBe(rows[1])
    expect(stage).toHaveBeenCalledWith(
      repository,
      ['one.txt', 'two.txt', 'three.txt'],
      status.untracked,
    )
  })

  it.each([true, false])('moves only the selected nonadjacent rows, staged=%s', async (staged) => {
    const files = ['a.txt', 'b.txt', 'c.txt'].map((path) => ({ path, status: 'M' }))
    status = { ...blank(), [staged ? 'staged' : 'changes']: files }
    const change = vi.spyOn(useGit.getState(), staged ? 'unstage' : 'stage').mockResolvedValue(true)
    await render()
    const lists = host.querySelectorAll('[role="listbox"]')
    const rows = lists[staged ? 0 : 1].querySelectorAll<HTMLElement>('[role="option"]')
    await click(rows[0])
    await act(async () =>
      rows[2].dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true })),
    )
    for (const reason of ['Escape', 'blur', 'pointercancel'])
      await dragRow(rows[0], lists[staged ? 1 : 0], reason, 2)
    await dragRow(rows[0], rows[1], undefined, 2)
    await dragRow(rows[0], host, undefined, 2)
    await dragRow(rows[0].querySelector('input')!, lists[staged ? 1 : 0])
    await dragRow(rows[0].querySelector('button')!, lists[staged ? 1 : 0])
    expect(change).not.toHaveBeenCalled()
    rows[0].focus()
    await dragRow(rows[2].querySelector('.git-file-marker')!, lists[staged ? 1 : 0], undefined, 2)
    expect(change).toHaveBeenCalledOnce()
    expect(change).toHaveBeenCalledWith(repository, ['a.txt', 'c.txt'], [files[0], files[2]])
    await dragRow(rows[1], lists[staged ? 1 : 0])
    expect(change).toHaveBeenLastCalledWith(repository, ['b.txt'], [files[1]])
  })

  it('counts only filtered members and keeps the dragged batch intact on release', async () => {
    const untracked = ['a.ts', 'b.md', 'c.ts'].map((path) => ({ path, status: '?' }))
    status = { ...blank(), untracked }
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(true)
    await render()
    const [index, worktree] = host.querySelectorAll('[role="listbox"]')
    await act(async () =>
      worktree.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }),
      ),
    )
    await filterStatusFiles('.ts')
    await dragRow(fileRow(worktree, 'a.ts'), index, undefined, 2)
    expect(stage).toHaveBeenCalledWith(repository, ['a.ts', 'c.ts'], [untracked[0], untracked[2]])
  })

  it('keeps a multi-file drag across an equivalent refresh but cancels changed rows and stale captures', async () => {
    const visible = [
      { path: 'first.txt', status: 'M' },
      { path: 'last.txt', status: 'M' },
    ]
    status = { ...blank(), changes: visible }
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(true)
    await render()
    const [index, worktree] = host.querySelectorAll('[role="listbox"]')
    const first = fileRow(worktree, 'first.txt')
    const last = fileRow(worktree, 'last.txt')
    await click(first)
    await act(async () =>
      last.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })),
    )
    const hit = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => index })
    const start = async () => {
      await act(async () => {
        pointer(first, 'pointerdown', 10)
        first.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, buttons: 1 }))
        pointer(first, 'pointermove', 100)
      })
      expect(index.closest('section')?.hasAttribute('data-index-drop')).toBe(true)
      expect(document.querySelector('[data-drag-count]')?.getAttribute('data-drag-count')).toBe('2')
    }
    try {
      await start()
      status = { ...status, changes: visible.map((file) => ({ ...file })) }
      await render()
      expect(index.closest('section')?.hasAttribute('data-index-drop')).toBe(true)
      await act(async () => pointer(last, 'lostpointercapture', 100, 2))
      expect(document.querySelector('[data-drag-count]')).not.toBeNull()
      await act(async () => pointer(first, 'pointerup', 100))
      expect(stage).toHaveBeenCalledWith(repository, ['first.txt', 'last.txt'], visible)
      expect(stage).toHaveBeenCalledOnce()
      await start()
      await act(async () => pointer(first, 'lostpointercapture', 100))
      expect(document.querySelector('[data-drag-count]')).toBeNull()
      await act(async () => pointer(first, 'pointerup', 100))
      await start()
      status = { ...status, changes: [visible[0], { path: 'last.txt', status: 'D' }] }
      await render()
      expect(document.querySelector('[data-drag-count]')).toBeNull()
      expect(host.querySelector('[data-index-drop]')).toBeNull()
      await act(async () => pointer(first, 'pointerup', 100))
      expect(stage).toHaveBeenCalledOnce()
      // Suppress a click from the cancelled drag, but not the next ordinary click.
      const singleClick = () =>
        first.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
      await act(async () => singleClick())
      expect(last.getAttribute('aria-selected')).toBe('true')
      await act(async () => {
        pointer(first, 'pointerdown', 10)
        pointer(first, 'pointermove', 12)
        pointer(first, 'pointerup', 12)
        singleClick()
      })
      expect(first.getAttribute('aria-selected')).toBe('true')
      expect(last.getAttribute('aria-selected')).toBe('false')
      expect(stage).toHaveBeenCalledOnce()
    } finally {
      if (hit) Object.defineProperty(document, 'elementFromPoint', hit)
      else Reflect.deleteProperty(document, 'elementFromPoint')
    }
  })

  it('prevents dragging conflicted files and omits them from a mixed selection', async () => {
    status = {
      ...blank(),
      untracked: [{ path: 'plain.txt', status: '?' }],
      conflicts: [{ path: 'conflicted.txt', status: 'UU' }],
    }
    const stage = vi.spyOn(useGit.getState(), 'stage').mockResolvedValue(true)
    await render()
    const [stagedList, changesList] = host.querySelectorAll('[role="listbox"]')
    const conflictRow = fileRow(changesList, 'conflicted.txt')
    expect(conflictRow.draggable).toBe(false)
    await dragRow(conflictRow, stagedList)
    expect(stage).not.toHaveBeenCalled()
    await act(async () =>
      changesList.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }),
      ),
    )
    await dragRow(fileRow(changesList, 'plain.txt'), stagedList)
    expect(stage).toHaveBeenCalledWith(repository, ['plain.txt'], status.untracked)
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
    expect(resolve).toHaveBeenNthCalledWith(1, repository, paths[0], 'ours', undefined, 'snapshot')
    expect(resolve).toHaveBeenNthCalledWith(2, repository, paths[1], 'ours', undefined, 'snapshot')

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
  it.each(['staged', 'changes'] as const)(
    'remembers the %s file view independently and selects only visible grouped rows',
    async (section) => {
      const files = [
        { path: 'a.txt', status: 'M' },
        { path: 'b.txt', status: 'A' },
        { path: 'c.txt', status: 'M' },
        { path: 'd.txt', status: 'D' },
      ]
      status = { ...blank(), staged: files, changes: files }
      const other = section === 'staged' ? 'changes' : 'staged'
      useSettings.setState({
        gitRepositoryViews: normalizePreferences({
          gitRepositoryViews: {
            [repository]: { [`${other}Tree`]: true, historyMode: 'list' },
          },
        }).gitRepositoryViews,
      })
      const patch = vi
        .spyOn(shellApi, 'patchPreferences')
        .mockImplementation(async (value) => normalizePreferences(value))
      await render()
      const picker = (id: string) =>
        host.querySelector<HTMLButtonElement>(
          `button[aria-label="${t('git.graph.fileView')} · ${t('git.section.' + id)}"]`,
        )!
      const group = t('文件分组视图')
      expect(picker(other).dataset.tip).toBe(t('git.graph.fileTree'))
      expect(picker(section).dataset.tip).toBe(t('git.graph.fileList'))
      expect(patch).not.toHaveBeenCalled()
      await click(picker(section))
      const options = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')]
      expect(options.map((item) => item.textContent)).toEqual([
        t('git.graph.fileList'),
        t('git.graph.fileTree'),
        group,
      ])
      await click(options[2])
      expect(picker(section).dataset.tip).toBe(group)
      expect(useSettings.getState().gitRepositoryViews[repository]).toMatchObject({
        [`${section}Mode`]: 'group',
        [`${other}Mode`]: 'tree',
        historyMode: 'list',
      })
      const list = picker(section).closest('section')!
      const extend = (name: string) =>
        act(async () =>
          list
            .querySelector(`[title="${name}"][aria-selected]`)!
            .dispatchEvent(
              new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }),
            ),
        )
      const selected = () =>
        [...list.querySelectorAll<HTMLElement>('[aria-selected=true]')].map((row) => row.title)
      await click(list.querySelector('[title="a.txt"][aria-selected]'))
      await extend('c.txt')
      expect(selected()).toEqual(['a.txt', 'c.txt'])
      await click(list.querySelector('[title="b.txt"][aria-selected]'))
      await click(list.querySelector(`[title="${t('文件分组新增')}"]`))
      await extend('a.txt')
      expect(selected()).toEqual(['a.txt'])
      await extend('c.txt')
      expect(selected()).toEqual(['a.txt', 'c.txt'])
      await act(async () => renderer.render(null))
      gitFilesNavigation.clear()
      await render()
      expect(picker(section).dataset.tip).toBe(group)
      expect(picker(other).dataset.tip).toBe(t('git.graph.fileTree'))
    },
  )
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
  async function prepareFirstPush() {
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
      remotes: [
        {
          name: 'origin',
          url: '/origin.git',
          fetchSnapshot: 'confirmed-fetch',
          push: { urls: ['/origin.git', '/backup.git'], snapshot: 'confirmed' },
        },
      ],
      refs: [{ name: 'feature', kind: 'local', sha: 'b'.repeat(40), upstream: '' }],
    }
    useGit.setState({ branches: { [repository]: branches } })
    vi.mocked(api.gitBranches).mockResolvedValue(branches)
    useSettings.setState({ gitRepositoryViews: {} })
    vi.spyOn(useSettings.getState(), 'patch').mockResolvedValue(true)
    gitFilesNavigation.set(repository, {
      message: 'First feature commit',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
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
    const switchBranch = async (name: string, upstream = '') => {
      status = { ...status, branch: name }
      const updated = {
        ...branches,
        current: name,
        branches: [{ ...branches.branches[0], name, upstream }],
      }
      vi.mocked(api.gitBranches).mockResolvedValue(updated)
      await act(async () =>
        useGit.setState({
          statuses: { [repository]: status },
          branches: { [repository]: updated },
        }),
      )
    }
    return { branches, refs, repositoryRefs, commit, pushSelection, push, switchBranch }
  }
  it('keeps an untracked branch mixed until push is chosen and marks a missing upstream as new', async () => {
    const { branches, refs, repositoryRefs, commit, pushSelection, push } = await prepareFirstPush()
    expect(push.checked).toBe(false)
    expect(push.indeterminate).toBe(true)
    expect(repositoryRefs).not.toHaveBeenCalled()

    await act(async () => push.click())
    expect(push.checked).toBe(true)
    await vi.waitFor(() => expect(repositoryRefs).toHaveBeenCalledOnce())
    expect(repositoryRefs).toHaveBeenCalledWith(repository, expect.any(String), true)
    expect(host.textContent).toContain(t('推送到全部地址', { count: 2 }))
    expect(host.textContent).toContain('/origin.git')
    expect(host.textContent).toContain('/backup.git')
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

    const newHead = 'c'.repeat(40)
    repositoryRefs.mockResolvedValue({
      ...refs,
      head: newHead,
      refs: [{ ...refs.refs[0], sha: newHead }],
    })
    await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    await vi.waitFor(() => expect(pushSelection).toHaveBeenCalledOnce())
    expect(commit).toHaveBeenCalledOnce()
    expect(pushSelection.mock.calls[0]?.[1]).toMatchObject({
      remote: 'origin',
      expectedUrl: 'confirmed-fetch',
      expectedPush: 'confirmed',
      requireNoUpstream: true,
      branches: [
        {
          local: 'feature',
          remote: 'feature',
          sha: newHead,
          remoteSha: null,
          track: true,
        },
      ],
    })
    // A separate Push dialog can establish a different upstream while this editor stays mounted.
    await act(async () => {
      useGit.setState({
        branches: {
          [repository]: {
            ...branches,
            branches: branches.branches.map((branch) => ({ ...branch, upstream: 'origin/review' })),
          },
        },
      })
    })
    const tracked = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.pushAfterCommitTo', { branch: 'origin/review' })}"]`,
    )!
    expect(tracked.closest('label')?.textContent).toContain('origin/review')
    expect(tracked.closest('label')?.textContent).not.toContain('origin/feature')
    expect(tracked.closest('label')?.querySelector('.text-warning')).toBeNull()
    expect(host.textContent).not.toContain('/backup.git')
  })
  it('exposes the complete missing-remote message and blocks first push without a destination', async () => {
    const { refs, repositoryRefs, commit, pushSelection, push } = await prepareFirstPush()
    repositoryRefs.mockResolvedValue({ ...refs, remotes: [], defaultPushRemote: '' })
    await act(async () => push.click())
    await vi.waitFor(() =>
      expect(host.querySelector(`[title="${t('error.git.noRemote')}"]`)).not.toBeNull(),
    )
    const message = host.querySelector(`[title="${t('error.git.noRemote')}"]`)!
    expect(message.textContent).toBe(t('error.git.noRemote'))
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true)
    expect(commit).not.toHaveBeenCalled()
    expect(pushSelection).not.toHaveBeenCalled()
  })
  it.each(['upstream', 'checkout'] as const)(
    'restores a usable mixed checkbox without reusing an earlier preview after a change of %s',
    async (change) => {
      const { refs, repositoryRefs, commit, pushSelection, push, switchBranch } =
        await prepareFirstPush()
      const trackedPush = vi.spyOn(api, 'gitPush').mockResolvedValue('')
      await act(async () => push.click())
      expect(push.checked).toBe(true)
      if (change === 'upstream') {
        await switchBranch('feature', 'mirror/review')
        expect(push.closest('label')?.textContent).toContain('mirror/review')
      } else {
        await switchBranch('second')
        expect(push.indeterminate).toBe(true)
        repositoryRefs.mockResolvedValue({
          ...refs,
          current: 'second',
          refs: [{ ...refs.refs[0], name: 'second' }],
        })
        await act(async () => push.click())
        expect(push.closest('label')?.textContent).toContain('origin/second')
      }
      await switchBranch('feature')
      expect(push.indeterminate).toBe(true)
      expect(push.checked).toBe(false)
      expect(host.textContent).not.toContain('/backup.git')
      expect(host.querySelector('[data-git-commit-push-marker]')).toBeNull()
      const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
      expect(submit.disabled).toBe(false)
      await click(submit)
      expect(commit).toHaveBeenCalledOnce()
      expect(repositoryRefs).toHaveBeenCalledTimes(change === 'upstream' ? 1 : 2)
      expect(pushSelection).not.toHaveBeenCalled()
      expect(trackedPush).not.toHaveBeenCalled()
    },
  )
  it('cancels the old checkout preview and keeps explicit opt-out across a branch refresh', async () => {
    const { refs, repositoryRefs, push, switchBranch } = await prepareFirstPush()
    let resolve!: (refs: GitRepositoryRefs) => void
    repositoryRefs.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    await act(async () => push.click())
    await switchBranch('second')
    expect(api.gitCancelRead).toHaveBeenCalledWith(repositoryRefs.mock.calls[0][1])
    await switchBranch('feature')
    await act(async () => resolve(refs))
    expect(push.indeterminate).toBe(true)
    expect(host.textContent).not.toContain('/backup.git')
    await act(async () => push.click())
    expect(host.textContent).toContain('/backup.git')
    await act(async () => push.click())
    await switchBranch('feature')
    expect(push.checked).toBe(false)
    expect(push.indeterminate).toBe(false)
    expect(repositoryRefs).toHaveBeenCalledTimes(2)
  })
  it.each([
    'push targets',
    'empty targets',
    'remote URL',
    'removed remote',
    'tracking ref',
    'upstream',
  ])('keeps the local commit and reopens Push if the first-push %s changed', async (change) => {
    const { refs, repositoryRefs, commit, pushSelection, push } = await prepareFirstPush()
    await act(async () => push.click())
    const original = refs.remotes[0]
    const updated = { ...refs }
    if (change === 'push targets')
      updated.remotes = [{ ...original, push: { urls: ['/other.git'], snapshot: 'changed' } }]
    else if (change === 'empty targets')
      updated.remotes = [{ ...original, push: { urls: [], snapshot: 'confirmed' } }]
    else if (change === 'remote URL') updated.remotes = [{ ...original, fetchSnapshot: 'changed' }]
    else if (change === 'removed remote') updated.remotes = []
    else if (change === 'upstream') updated.refs = [{ ...refs.refs[0], upstream: 'mirror/review' }]
    else
      updated.refs = [
        ...refs.refs,
        {
          kind: 'remote',
          name: 'origin/feature',
          sha: 'd'.repeat(40),
          upstream: '',
        },
      ]
    repositoryRefs.mockResolvedValue(updated)
    const dispatch = vi.spyOn(window, 'dispatchEvent')
    await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    await vi.waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'gitgt:git-action', detail: 'push' }),
      ),
    )
    expect(commit).toHaveBeenCalledOnce()
    expect(repositoryRefs).toHaveBeenCalledTimes(2)
    expect(pushSelection).not.toHaveBeenCalled()
  })
  it('keeps first push protection on a confirmed hook retry', async () => {
    const { push, pushSelection, commit } = await prepareFirstPush()
    pushSelection.mockRejectedValueOnce({
      code: 'git.graphChanged',
      params: { failedHook: 'true', retrySnapshot: 'retry-token' },
    })
    await act(async () => push.click())
    await click(host.querySelector('button[type="submit"]'))
    try {
      const retry = useUi.getState().gitFailure?.retryHookFailure
      await act(async () => {
        expect(await retry?.()).toBe(true)
      })
      expect(commit).toHaveBeenCalledOnce()
      expect(pushSelection).toHaveBeenCalledTimes(2)
      expect(pushSelection).toHaveBeenLastCalledWith(repository, {
        ...pushSelection.mock.calls[0][1],
        requireNoUpstream: true,
        retrySnapshot: 'retry-token',
      })
    } finally {
      useUi.getState().closeGitFailure()
    }
  })
  it.each(['commit refresh', 'git.graphChanged', 'git.remoteChanged'] as const)(
    'reopens Push once after the write lock is released for a stale first push detected by %s',
    async (source) => {
      const { branches, commit, repositoryRefs, push, pushSelection } = await prepareFirstPush()
      const trackedPush = vi.spyOn(api, 'gitPush').mockResolvedValue('')
      await act(async () => push.click())
      if (source === 'commit refresh') {
        vi.mocked(api.gitBranches).mockResolvedValue({
          ...branches,
          branches: [{ ...branches.branches[0], upstream: 'mirror/review' }],
        })
      } else pushSelection.mockRejectedValue({ code: source, params: {} })
      const review = vi.fn((_event: Event) => useGit.getState().busy)
      window.addEventListener('gitgt:git-action', review)
      try {
        await click(host.querySelector('button[type="submit"]'))
        expect(review).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: 'push' }))
        expect(review).toHaveReturnedWith(null)
        expect(commit).toHaveBeenCalledOnce()
        expect(repositoryRefs).toHaveBeenCalledTimes(source === 'commit refresh' ? 1 : 2)
        expect(pushSelection).toHaveBeenCalledTimes(source === 'commit refresh' ? 0 : 1)
        expect(trackedPush).not.toHaveBeenCalled()
        if (source === 'commit refresh')
          expect(push.closest('label')?.textContent).toContain('mirror/review')
        else expect(push.indeterminate).toBe(true)
      } finally {
        window.removeEventListener('gitgt:git-action', review)
      }
    },
  )
  it.each([
    { urls: [], snapshot: 'confirmed' },
    { urls: ['/origin.git'], snapshot: '' },
  ])('blocks automatic first push for invalid destinations %o', async (target) => {
    const { refs, repositoryRefs, push, pushSelection } = await prepareFirstPush()
    repositoryRefs.mockResolvedValue({
      ...refs,
      remotes: [{ ...refs.remotes[0], push: target }],
    })
    await act(async () => push.click())
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(host.textContent).toContain(t('error.git.invalidRemote'))
    expect(submit.disabled).toBe(true)
    await act(async () => push.click())
    expect(host.textContent).not.toContain(t('error.git.invalidRemote'))
    expect(submit.disabled).toBe(false)
    expect(pushSelection).not.toHaveBeenCalled()
  })
  it('cancels a revoked first-push preview and reads a fresh plan when selected again', async () => {
    const { repositoryRefs, push } = await prepareFirstPush()
    repositoryRefs.mockImplementationOnce(() => new Promise(() => {}))
    await act(async () => push.click())
    const request = repositoryRefs.mock.calls[0][1]
    await act(async () => push.click())
    expect(api.gitCancelRead).toHaveBeenCalledWith(request)
    await act(async () => push.click())
    expect(repositoryRefs).toHaveBeenCalledTimes(2)
    expect(host.textContent).toContain('/backup.git')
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

describe('file section batch menus', () => {
  const trigger = (staged: boolean) =>
    host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t(staged ? '更多已暂存操作' : '更多未暂存操作')}"]`,
    )!
  const options = () =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'))
  const actionLabel = (button: HTMLButtonElement) => button.querySelector('.truncate')?.textContent
  const option = (key: string) => options().find((button) => actionLabel(button) === t(key))!
  const expectBatch = (key: string, kind: string, files: readonly { status: string }[]) => {
    const button = option(key)
    const code = kind === '全部' || kind === '除新增外的改动' ? '' : files[0].status
    expect(button.textContent).toBe(t(key) + files.length + (code ? ' ' + code : ''))
    if (code) {
      const mark = host.querySelector(`.git-file-status[aria-label="${code}"]`)!
      expect(button.querySelector('.git-file-status')?.className).toBe(mark.className)
    }
  }
  const allTypes = [
    { path: 'draft.txt', status: 'A' },
    { path: 'edit.txt', status: 'M' },
    { path: 'src/edit.txt', status: 'M' },
    { path: 'remove.txt', status: 'D' },
    { path: 'move.txt', originalPath: 'old.txt', status: 'R' },
    { path: 'copy.txt', originalPath: 'source.txt', status: 'C' },
    { path: 'link.txt', status: 'T' },
  ]
  const untracked = [{ path: 'new.txt', status: '?' }]
  const existing = allTypes.filter((file) => !['A', 'C'].includes(file.status))
  const groups = [
    ['新增', [allTypes[0]]],
    ['修改', [allTypes[1], allTypes[2]]],
    ['删除', [allTypes[3]]],
    ['重命名', [allTypes[4]]],
    ['复制', [allTypes[5]]],
    ['类型变更', [allTypes[6]]],
    ['除新增外的改动', existing],
  ] as const

  async function renderFiltered(mode: 'tree' | 'group') {
    gitFilesNavigation.set(repository, {
      message: '',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
      stagedMode: mode,
      changesMode: mode,
      search: '.TXT',
      width: 0.42,
      upper: 0.48,
    })
    await render()
  }

  async function filteredTree() {
    status = {
      ...blank(),
      staged: [...allTypes, { path: 'staged-only.md', status: 'M' }],
      changes: [...allTypes, { path: 'hidden.md', status: 'M' }],
      untracked: [...untracked, { path: 'hidden-new.md', status: '?' }],
      conflicts: [{ path: 'conflict.txt', status: 'DD' }],
    }
    await renderFiltered('tree')
    for (const tree of host.querySelectorAll('[role="tree"]')) {
      await click(tree.querySelector('[role="treeitem"][title="src"]'))
      expect(tree.querySelector('[title="src/edit.txt"]')).toBeNull()
    }
  }

  describe('group header actions', () => {
    const added = { path: 'draft.txt', status: 'A' }
    const renamed = { path: 'move.txt', originalPath: 'old.txt', status: 'R' }
    const header = (key: string) =>
      host.querySelector<HTMLButtonElement>(`[role="treeitem"][title="${t(key)}"]`)!
    const action = (key: string, label: string) =>
      header(key).parentElement!.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!

    beforeEach(async () => {
      status = {
        ...blank(),
        staged: [
          { path: 'edit.txt', status: 'M' },
          { path: 'src/edit.txt', status: 'M' },
          { path: 'hidden.md', status: 'M' },
          renamed,
          { path: 'move.md', originalPath: 'old.md', status: 'R' },
        ],
        changes: [added, { path: 'other.md', status: 'A' }, { path: 'unknown.txt', status: 'X' }],
        untracked: [...untracked, { path: 'hidden-new.md', status: '?' }],
        conflicts: [{ path: 'conflict.txt', status: 'DD' }],
      }
      await renderFiltered('group')
    })

    it('stages and unstages collapsed groups with filtered statuses and paths', async () => {
      const unstage = vi.spyOn(api, 'gitUnstage').mockResolvedValue(undefined)
      await click(header('文件分组新增'))
      await click(header('文件分组重命名'))
      await click(action('文件分组新增', t('暂存所有新增')))
      expect(api.gitStage).toHaveBeenCalledExactlyOnceWith(
        repository,
        ['draft.txt', 'new.txt'],
        [added, ...untracked],
      )
      expect(header('文件分组新增').getAttribute('aria-expanded')).toBe('false')
      await click(action('文件分组重命名', t('取消暂存所有重命名')))
      expect(unstage).toHaveBeenCalledExactlyOnceWith(repository, [renamed.path], [renamed])
      expect(header('文件分组重命名').getAttribute('aria-expanded')).toBe('false')
      expect(useUi.getState().confirmReq).toBeNull()
    })

    it('confirms only filtered additions before discarding a collapsed group', async () => {
      const discard = vi
        .spyOn(api, 'gitDiscardChanges')
        .mockResolvedValue({ restored: [], deleted: [], error: null })
      await click(header('文件分组新增'))
      for (const answer of [false, true]) {
        await click(action('文件分组新增', t('丢弃所有新增')))
        expect(useUi.getState().confirmReq).toMatchObject({
          title: t('丢弃所有新增'),
          danger: true,
          message: t('确认删除新增文件', { count: 2 }),
          details: [{ label: 'draft.txt' }, { label: 'new.txt' }],
        })
        expect(discard).not.toHaveBeenCalled()
        await act(async () => useUi.getState().answerConfirm(answer))
        if (!answer) expect(discard).not.toHaveBeenCalled()
      }
      expect(discard).toHaveBeenCalledExactlyOnceWith(
        repository,
        [added.path],
        ['new.txt'],
        [added],
        'snapshot',
      )
    })

    it('expands and selects only the filtered staged group without writing', async () => {
      const unstage = vi.spyOn(api, 'gitUnstage').mockResolvedValue(undefined)
      await click(host.querySelector('[aria-selected][title="old.txt → move.txt"]'))
      await click(header('文件分组修改'))
      expect(host.querySelector('[aria-selected][title="edit.txt"]')).toBeNull()
      await click(action('文件分组修改', t('选中整组文件', { type: t('文件分组修改') })))
      expect(header('文件分组修改').getAttribute('aria-expanded')).toBe('true')
      const selected = host.querySelectorAll<HTMLElement>('[role="treeitem"][aria-selected=true]')
      expect([...selected].map((row) => row.title)).toEqual(['edit.txt', 'src/edit.txt'])
      expect(unstage).not.toHaveBeenCalled()
      expect(api.gitStage).not.toHaveBeenCalled()
      expect(useUi.getState().confirmReq).toBeNull()
    })

    it('omits actions for conflicts and unknowns and locks writes while busy', async () => {
      for (const key of ['文件分组冲突', '文件分组其他']) {
        const toggle = header(key)
        expect(toggle.parentElement!.querySelectorAll('button')).toHaveLength(1)
      }
      const writes = () => [
        action('文件分组新增', t('暂存所有新增')),
        action('文件分组新增', t('丢弃所有新增')),
        action('文件分组重命名', t('取消暂存所有重命名')),
      ]
      for (const lock of [{ busy: 'commit' }, { indexPending: { [repository]: 1 } }]) {
        expect(writes().every((button) => !button.disabled)).toBe(true)
        await act(async () => useGit.setState(lock))
        expect(writes().every((button) => button.disabled)).toBe(true)
        await act(async () => useGit.setState({ busy: null, indexPending: {} }))
      }
    })
  })

  it.each([true, false])(
    'rechecks the displayed status and origins for every filtered file (staged %s)',
    async (staged) => {
      const unstage = vi.spyOn(api, 'gitUnstage').mockResolvedValue(undefined)
      await filteredTree()
      const files = staged ? allTypes : [...allTypes, ...untracked]
      await click(trigger(staged).previousElementSibling)
      expect(staged ? unstage : api.gitStage).toHaveBeenCalledWith(
        repository,
        files.map((file) => file.path),
        files,
      )
    },
  )

  it.each([true, false])('directly updates only the filtered type (staged %s)', async (staged) => {
    const unstage = vi.spyOn(api, 'gitUnstage').mockResolvedValue(undefined)
    await filteredTree()
    const action = staged ? unstage : vi.mocked(api.gitStage)
    const button = trigger(staged)
    expect(button.previousElementSibling?.textContent).toBe(
      t(staged ? 'git.unstageAll' : 'git.stageAll'),
    )
    expect(button.dataset.tip).toBe(button.getAttribute('aria-label'))
    for (const [kind, files] of groups) {
      const rows = !staged && kind === '新增' ? [...files, ...untracked] : files
      const key =
        (staged ? '取消暂存' : '暂存') + (kind === '除新增外的改动' ? kind : '所有' + kind)
      await click(button)
      expect(document.activeElement).toBe(options()[0])
      expect(option('git.discardAllChanges') == null).toBe(staged)
      expectBatch(key, kind, rows)
      await click(option(key))
      expect(useUi.getState().confirmReq).toBeNull()
      expect(action).toHaveBeenLastCalledWith(
        repository,
        rows.map((row) => row.path),
        rows,
      )
      expect(options()).toHaveLength(0)
    }
    expect(action).toHaveBeenCalledTimes(groups.length)
    expect(staged ? api.gitStage : unstage).not.toHaveBeenCalled()
  })

  it('requires a path-specific confirmation for every discard and keeps Discard all last and red', async () => {
    const discard = vi
      .spyOn(api, 'gitDiscardChanges')
      .mockResolvedValue({ restored: [], deleted: [], error: null })
    await filteredTree()
    const button = trigger(false)
    for (const [kind, tracked] of [...groups, ['全部', allTypes] as const]) {
      const newFiles = kind === '新增' || kind === '全部' ? untracked : []
      const rows = [...tracked, ...newFiles]
      const key =
        kind === '全部'
          ? 'git.discardAllChanges'
          : kind === '除新增外的改动'
            ? '丢弃除新增外的改动'
            : '丢弃所有' + kind
      await click(button)
      expect(options().at(-1)).toBe(option('git.discardAllChanges'))
      expect(options().at(-2)).toBe(option('丢弃除新增外的改动'))
      expect(options().filter((button) => button.dataset.menuTone === 'danger')).toEqual(
        options().slice(-2),
      )
      expectBatch(key, kind, rows)
      await click(option(key))
      const req = useUi.getState().confirmReq!
      expect(req).toMatchObject({ title: t(key), danger: true })
      expect(req.details).toEqual(
        rows.map((file) =>
          expect.objectContaining({
            label: file.status === 'R' ? 'move.txt → old.txt' : file.path,
          }),
        ),
      )
      expect(req.message).toContain(String(rows.length))
      if (kind === '全部') expect(req.message).toBe(t('确认丢弃全部改动', { count: 8, removed: 3 }))
      if (kind === '新增' || kind === '复制')
        expect(req.message).toBe(t('确认删除新增文件', { count: rows.length }))
      await act(async () => useUi.getState().answerConfirm(false))
      expect(discard).not.toHaveBeenCalled()
      await click(button)
      await click(option(key))
      expect(discard).not.toHaveBeenCalled()
      await act(async () => useUi.getState().answerConfirm(true))
      expect(discard).toHaveBeenCalledExactlyOnceWith(
        repository,
        tracked.map((file) => file.path),
        newFiles.map((file) => file.path),
        tracked,
        'snapshot',
      )
      discard.mockClear()
    }
  })

  const previewRows = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-menu-preview] [data-tip]'))
  const keyOn = async (target: Element, key: string) => {
    await act(async () =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
    )
  }
  const waitForPreview = async () => {
    await act(async () => vi.advanceTimersByTimeAsync(450))
  }

  it.each([true, false])(
    'previews the actual filtered paths on hover without writing (staged %s)',
    async (staged) => {
      await filteredTree()
      const controller = new AbortController()
      vi.useFakeTimers()
      installTooltips(controller.signal)
      try {
        await click(trigger(staged))
        const hover = async (el: Element) => {
          await act(async () => el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
          await waitForPreview()
        }
        for (const [kind, files] of groups) {
          const key =
            (staged ? '取消暂存' : '暂存') + (kind === '除新增外的改动' ? kind : '所有' + kind)
          const expected = !staged && kind === '新增' ? [...files, ...untracked] : files
          await hover(option(key).lastElementChild!)
          expect(previewRows().map((row) => row.dataset.tip)).toEqual(
            expected.map((file) =>
              'originalPath' in file ? `${file.originalPath} → ${file.path}` : file.path,
            ),
          )
          expect(
            previewRows().map((row) => row.querySelector('.git-file-status')?.textContent),
          ).toEqual(expected.map((file) => (file.status === '?' ? 'A' : file.status)))
        }
        if (!staged) {
          await hover(option('丢弃除新增外的改动').lastElementChild!)
          expect(previewRows()).toHaveLength(existing.length)
          await hover(option('git.discardAllChanges').lastElementChild!)
          expect(previewRows()).toHaveLength(allTypes.length + untracked.length)
          const rename = previewRows().find((row) => row.dataset.tip === 'old.txt → move.txt')!
          rename.dispatchEvent(new Event('pointerover', { bubbles: true }))
          await waitForPreview()
          expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('old.txt → move.txt')
        }
        await keyOn(document.activeElement!, 'Escape')
        expect(previewRows()).toHaveLength(0)
        expect(api.gitStage).not.toHaveBeenCalled()
        expect(useUi.getState().confirmReq).toBeNull()
      } finally {
        controller.abort()
        vi.useRealTimers()
      }
    },
  )

  it('keeps large previews bounded and lets the keyboard reach the final file and return safely', async () => {
    const files = Array.from({ length: 1200 }, (_, index) => ({
      status: 'M',
      path: `src/${index}/${'nested/'.repeat(12)}<name>.test.ts`,
    }))
    status = { ...blank(), changes: files }
    await render()
    vi.useFakeTimers()
    try {
      await click(trigger(false))
      const action = option('暂存所有修改')
      await waitForPreview()
      expect(previewRows().length).toBeGreaterThan(0)
      expect(previewRows().length).toBeLessThan(40)
      await keyOn(action, 'ArrowRight')
      expect(document.activeElement).toBe(previewRows()[0])
      await keyOn(document.activeElement!, 'End')
      const last = previewRows().at(-1)!
      expect(document.activeElement).toBe(last)
      await act(async () =>
        option('git.discardAllChanges').lastElementChild!.dispatchEvent(
          new MouseEvent('mouseover', { bubbles: true }),
        ),
      )
      await waitForPreview()
      expect(document.activeElement).toBe(last)
      expect(last.dataset.tip).toBe(files.at(-1)!.path)
      expect(last.textContent).toContain('<name>.test.ts')
      expect(last.querySelector('name')).toBeNull()
      await keyOn(last, 'Enter')
      expect(api.gitStage).not.toHaveBeenCalled()
      await keyOn(last, 'Escape')
      expect(document.activeElement).toBe(action)
      await waitForPreview()
      expect(previewRows()).toHaveLength(0)
      await keyOn(action, 'Escape')
      expect(document.activeElement).toBe(trigger(false))
    } finally {
      vi.useRealTimers()
    }
  })

  it('closes the preview when a status refresh replaces its menu action', async () => {
    status = { ...blank(), changes: allTypes }
    await render()
    vi.useFakeTimers()
    try {
      await click(trigger(false))
      await waitForPreview()
      expect(previewRows()[0].dataset.tip).toBe('draft.txt')
      status = { ...status, changes: existing }
      await act(async () => useGit.setState({ statuses: { [repository]: status } }))
      expect(options()[0]).toBe(option('暂存所有修改'))
      expect(previewRows()).toHaveLength(0)
      expect(api.gitStage).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('discards a selected worktree edit against its index version and refreshes after a partial write', async () => {
    const file = { path: 'partial.txt', status: 'M' }
    status = { ...blank(), staged: [file], changes: [file] }
    const discard = vi.spyOn(api, 'gitDiscardChanges').mockImplementation(async () => {
      status = { ...status, changes: [] }
      return {
        restored: [file.path],
        deleted: [],
        error: { code: 'git.discardStatusChanged', params: { path: file.path } },
      }
    })
    await render()
    const row = host.querySelectorAll('[role="option"]')[1]
    await act(async () => row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
    await click(option('git.discardChanges'))
    expect(api.gitDiscardSnapshot).toHaveBeenCalledWith(repository, [file.path])
    expect(useUi.getState().confirmReq?.message).toBe(t('确认丢弃未暂存改动', { count: 1 }))
    await act(async () => useUi.getState().answerConfirm(true))
    expect(discard).toHaveBeenCalledExactlyOnceWith(repository, [file.path], [], [file], 'snapshot')
    expect(useGit.getState().statuses[repository]).toMatchObject({ staged: [file], changes: [] })
    expect(trigger(false).disabled).toBe(true)
    expect(useUi.getState().gitFailure?.message).toContain(file.path)
  })

  it('closes on Escape, busy or empty state and never picks a conflict or a late addition', async () => {
    status = { ...blank(), untracked, conflicts: [{ path: 'conflict.txt', status: 'AA' }] }
    const discard = vi
      .spyOn(api, 'gitDiscardChanges')
      .mockResolvedValue({ restored: [], deleted: ['new.txt'], error: null })
    await render()
    const button = trigger(false)
    expect(trigger(true).disabled).toBe(true)
    await click(button)
    expect(options().map(actionLabel)).toEqual(
      ['暂存所有新增', '丢弃所有新增', 'git.discardAllChanges'].map((key) => t(key)),
    )
    await act(async () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    )
    expect(document.activeElement).toBe(button)
    for (const lock of [{ busy: 'commit' }, { indexPending: { [repository]: 1 } }]) {
      await click(button)
      await act(async () => useGit.setState(lock))
      expect(button.disabled).toBe(true)
      expect(options()).toHaveLength(0)
      await act(async () => useGit.setState({ busy: null, indexPending: {} }))
    }
    await click(button)
    await click(option('git.discardAllChanges'))
    status = { ...status, untracked: [{ path: 'late.txt', status: '?' }] }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    await act(async () => useUi.getState().answerConfirm(true))
    expect(discard).toHaveBeenCalledExactlyOnceWith(repository, [], ['new.txt'], [], 'snapshot')
    await click(button)
    await act(async () =>
      useGit.setState({ statuses: { [repository]: { ...status, untracked: [] } } }),
    )
    expect(button.disabled).toBe(true)
    expect(options()).toHaveLength(0)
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

it.each(['staged', 'changes'] as const)(
  'reveals an AI target inside a collapsed %s group',
  async (section) => {
    status = { ...blank(), [section]: [{ path: 'src/target.ts', status: 'M' }] }
    useSettings.setState({
      gitRepositoryViews: normalizePreferences({
        gitRepositoryViews: { [repository]: { [`${section}Mode`]: 'group' } },
      }).gitRepositoryViews,
    })
    await render()
    const group = host.querySelector(`[role="treeitem"][title="${t('文件分组修改')}"]`)!
    const target = () => host.querySelector('[role="treeitem"][title="src/target.ts"]')
    await click(group)
    expect(target()).toBeNull()
    await act(async () => locateAiFile(repository, 'src/target.ts', 1))
    expect(target()?.getAttribute('aria-selected')).toBe('true')
    await click(group)
    expect(target()).toBeNull()
  },
)

it.each([
  ['staged', 'tree'],
  ['changes', 'tree'],
  ['staged', 'group'],
  ['changes', 'group'],
] as const)(
  'limits %s menu actions to the current filter and section, including collapsed %s children',
  async (section, mode) => {
    const files = ['one.txt', 'hidden.ts', 'moved.txt', 'src/two.txt'].map((path) => ({
      path,
      status: path === 'src/two.txt' ? 'D' : 'M',
    }))
    status = { ...blank(), [section]: files }
    gitFilesNavigation.set(repository, {
      message: '',
      amend: false,
      skipHooks: false,
      signOff: false,
      push: false,
      stagedMode: mode,
      changesMode: mode,
      search: '',
      width: 0.42,
      upper: 0.48,
    })
    await render()
    const tree = host.querySelectorAll('[role="tree"]')[section === 'staged' ? 0 : 1]
    const parent = mode === 'group' ? t('文件分组删除') : 'src'
    await click(tree.querySelector(`[role="treeitem"][title="${parent}"]`))
    await act(async () =>
      tree.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }),
      ),
    )
    await filterStatusFiles('.TXT')
    expect(tree.querySelector('[title="src/two.txt"]')).toBeNull()
    expect(tree.querySelectorAll('[aria-selected="true"]')).toHaveLength(2)
    const open = () =>
      act(async () =>
        tree
          .querySelector('[role="treeitem"][title="one.txt"]')!
          .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })),
      )
    await open()
    // The index changed outside GitGT while the menu was open.
    status = {
      ...blank(),
      [section]: files.filter((file) => file.path !== 'moved.txt'),
      [section === 'staged' ? 'changes' : 'staged']: [files[2]],
    }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    const remove = vi.spyOn(useGit.getState(), 'removeFiles').mockResolvedValue(undefined)
    await click(
      [...document.querySelectorAll('[role="menu"] button')].find(
        (button) => button.textContent === t('git.removeFiles'),
      ) ?? null,
    )
    expect(remove).toHaveBeenCalledExactlyOnceWith(repository, ['one.txt', 'src/two.txt'])
    remove.mockRestore()
    await open()
    expect(document.querySelector('[role="menu"]')).not.toBeNull()
    status = { ...status, [section]: [files[1], files[3]] }
    await act(async () => useGit.setState({ statuses: { [repository]: status } }))
    expect(document.querySelector('[role="menu"]')).toBeNull()
  },
)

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

it.each([
  { diffView: 'unified', staged: false },
  { diffView: 'unified', staged: true },
  { diffView: 'split', staged: false },
  { diffView: 'split', staged: true },
] as const)(
  'keeps filtered patches read-only in $diffView view (staged=$staged) until raw text returns',
  async ({ diffView, staged }) => {
    gitFilesNavigation.set(repository, {
      ...gitFilesNavigation.get(repository),
      diffView,
    } as NonNullable<ReturnType<typeof gitFilesNavigation.get>>)
    status = { ...blank(), [staged ? 'staged' : 'changes']: [{ path: 'file.txt', status: 'M' }] }
    useSettings.setState({ builtinTextEditor: true })
    const apply = vi.spyOn(api, 'gitApplyLines').mockResolvedValue(undefined)
    const read = vi.mocked(api.gitDiffFull)
    const toggle = () =>
      host.querySelector<HTMLButtonElement>(`[aria-label="${t('忽略空白差异')}"]`)!
    const hunk = () =>
      host.querySelector(
        `[data-diff-header] button[title="${t(staged ? 'git.unstageHunk' : 'git.stageHunk')}"]`,
      )
    await render()
    expect(toggle().getAttribute('aria-pressed')).toBe('false')
    const format = host.querySelector('[data-preview-encoding]')!
    expect(format.textContent).toBe('UTF-8 · LF')
    expect(format.previousElementSibling?.querySelector('[data-file-preview-title]')).toBeTruthy()
    expect(hunk()).not.toBeNull()
    await click(host.querySelector('[data-diff-side="new"]'))
    read.mockResolvedValueOnce({
      patch: '@@ -10 +10 @@\n-before\n+after\n',
      binary: false,
      truncated: false,
    })
    await click(toggle())
    expect(read).toHaveBeenLastCalledWith(
      repository,
      'file.txt',
      staged,
      false,
      true,
      expect.any(String),
      true,
      true,
    )
    expect(toggle().getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe('after')
    expect(host.querySelector('[data-diff-header] button')).toBeNull()
    await click(host.querySelector('[data-diff-side="new"]'))
    expect(host.querySelector('[data-diff-header] button')).toBeNull()
    expect(apply).not.toHaveBeenCalled()
    read.mockRejectedValueOnce({ code: 'git.readCancelled' })
    await act(async () => useTabs.getState().bump(repository))
    expect(host.textContent).not.toContain(t('忽略空白后没有文本差异'))
    expect(host.querySelector('[data-diff-header]')).toBeNull()
    read.mockResolvedValueOnce({ patch: '', binary: false, truncated: false })
    await act(async () => useTabs.getState().bump(repository))
    expect(host.textContent).toContain(t('忽略空白后没有文本差异'))
    await click(host.querySelector('[role="status"] button'))
    expect(read).toHaveBeenLastCalledWith(
      repository,
      'file.txt',
      staged,
      false,
      true,
      expect.any(String),
      false,
      true,
    )
    expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe('new')
    expect(hunk()).not.toBeNull()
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
  expect(host.querySelector(`[aria-label="${t('忽略空白差异')}"]`)).toBeNull()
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

it('cycles remaining blocks without changing Git state, even when the preview cannot scroll further', async () => {
  status = { ...blank(), conflicts: [{ path: 'file.txt', status: 'UU' }] }
  await act(async () => {
    await import('./GitConflictPreview')
  })
  const initial = await api.gitConflictPreview(repository, 'file.txt', 'fixture')
  const blocks = [0, 1, 2].map((index) => ({
    ...initial.blocks[0],
    id: String(index),
    startLine: 2 + index * 6,
    endLine: 6 + index * 6,
  }))
  vi.mocked(api.gitConflictPreview).mockResolvedValue({ ...initial, blocks })
  const resolve = vi.spyOn(api, 'gitResolveConflict').mockResolvedValue(undefined)
  await render()
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  const next = t('下一个未解决的冲突'),
    prev = t('上一个未解决的冲突')
  await vi.waitFor(() => expect(host.querySelectorAll('[data-conflict-block]')).toHaveLength(3))
  expect(host.textContent).toContain(t('剩余 {count} 个冲突块', { count: 3 }))
  expect(button(next)?.dataset.tip).toBe(next)
  const reads = vi.mocked(api.gitConflictPreview).mock.calls.length
  const headers = [...host.querySelectorAll<HTMLElement>('[data-conflict-block]')]
  const pane = host.querySelector<HTMLElement>('.diff-selectable')!
  let offset = 0
  Object.defineProperty(pane, 'scrollTop', {
    get: () => offset,
    set: (top: number) => {
      offset = Math.min(200, top)
    },
  })
  headers.forEach((header, index) =>
    vi
      .spyOn(header, 'getBoundingClientRect')
      .mockImplementation(() => new DOMRect(0, 50 + index * 150 - offset, 100, 24)),
  )
  for (const [action, index, top] of [
    [next, 0, 50],
    [next, 1, 200],
    [next, 2, 200],
    [next, 0, 50],
    [prev, 2, 200],
    [prev, 1, 200],
  ] as const) {
    await click(button(action))
    expect(offset).toBe(top)
    expect(host.querySelector('[data-conflict-block][aria-current="location"]')).toBe(
      headers[index],
    )
  }
  pane.scrollTop = 24
  pane.dispatchEvent(new Event('scroll'))
  await click(button(next))
  expect(offset).toBe(50)
  expect(api.gitConflictPreview).toHaveBeenCalledTimes(reads)
  expect(resolve).not.toHaveBeenCalled()
  expect(api.gitStage).not.toHaveBeenCalled()
  vi.mocked(api.gitConflictPreview).mockResolvedValue({ ...initial, fingerprint: 'remaining' })
  await act(async () => useTabs.getState().bump(repository))
  expect(host.textContent).toContain(t('剩余 {count} 个冲突块', { count: 1 }))
  expect(button(next)).toBeNull()
  expect(button(prev)).toBeNull()
  expect(button(t('定位未解决的冲突'))).not.toBeNull()
  expect(host.querySelector('[aria-current="location"]')).toBeNull()
  vi.mocked(api.gitConflictPreview).mockResolvedValue({ ...initial, truncated: true })
  await act(async () => useTabs.getState().bump(repository))
  expect(button(t('定位未解决的冲突'))).toBeNull()
  expect(host.textContent).not.toContain(t('剩余 {count} 个冲突块', { count: 1 }))
})

it('crosses filtered conflict files at both edges, revealing only the selected file on demand', async () => {
  await import('./GitConflictPreview')
  gitFilesNavigation.set(repository, {
    message: '',
    amend: false,
    skipHooks: false,
    signOff: false,
    push: false,
    stagedMode: 'tree',
    changesMode: 'tree',
    search: '.TXT',
    width: 0.42,
    upper: 0.48,
    conflictIntent: ['src/b.txt'],
  })
  status.conflicts = ['a.txt', 'hidden.ts', 'src/b.txt'].map((path) => ({ path, status: 'UU' }))
  const preview = vi.mocked(api.gitConflictPreview)
  const data = await preview(repository, 'fixture', 'fixture')
  preview.mockClear().mockImplementation(async (_, path) =>
    path === 'a.txt'
      ? data
      : {
          ...data,
          blocks: [...data.blocks, { ...data.blocks[0], id: 'end', startLine: 9, endLine: 13 }],
        },
  )
  const resolve = vi.spyOn(api, 'gitResolveConflict').mockResolvedValue(undefined)
  await render()
  const folder = host.querySelector('[role="treeitem"][title="src"]')
  await click(folder)
  expect(folder?.getAttribute('aria-expanded')).toBe('false')
  const next = host.querySelector<HTMLButtonElement>(
    `button[aria-label="${t('下一个未解决的冲突')}"]`,
  )!
  const prev = host.querySelector<HTMLButtonElement>(
    `button[aria-label="${t('上一个未解决的冲突')}"]`,
  )!
  expect(preview).toHaveBeenCalledOnce()
  for (const [button, path, index, reads] of [
    [prev, 'src/b.txt', 1, 2],
    [prev, 'src/b.txt', 0, 2],
    [prev, 'a.txt', 0, 3],
    [next, 'src/b.txt', 0, 4],
    [next, 'src/b.txt', 1, 4],
    [next, 'a.txt', 0, 5],
  ] as const) {
    button.focus()
    await click(button)
    expect(document.activeElement).toBe(button)
    expect(preview).toHaveBeenCalledTimes(reads)
    expect(preview.mock.calls.at(-1)?.[1]).toBe(path)
    expect(
      host.querySelector('[role="treeitem"][aria-selected="true"]')?.getAttribute('title'),
    ).toBe(path)
    expect(
      host.querySelector('[aria-current="location"]')?.getAttribute('data-conflict-block'),
    ).toBe(String(index))
  }
  expect(folder?.getAttribute('aria-expanded')).toBe('true')
  expect(preview.mock.calls.some(([, path]) => path === 'hidden.ts')).toBe(false)
  expect(resolve).not.toHaveBeenCalled()
  expect(api.gitStage).not.toHaveBeenCalled()
})

it('stops once per unresolved file without readable blocks and ignores cancelled entry targets', async () => {
  await import('./GitImagePreview')
  await import('./GitConflictPreview')
  status.conflicts = ['a.svg', 'b.bin', 'c.txt', 'd.txt'].map((path) => ({ path, status: 'UU' }))
  vi.spyOn(api, 'gitImageComparison').mockResolvedValue({
    mime: 'image/svg+xml',
    before: { data: null, skipped: true },
    after: { data: null, skipped: false },
  })
  const preview = vi.mocked(api.gitConflictPreview)
  const data = await preview(repository, 'fixture', 'fixture')
  let finish!: (value: typeof data) => void
  preview
    .mockClear()
    .mockImplementation(async (_, path) =>
      path === 'd.txt'
        ? new Promise((resolve) => (finish = resolve))
        : { ...data, blocks: [], truncated: path !== 'c.txt' },
    )
  await render()
  const next = host.querySelector<HTMLButtonElement>(
    `button[aria-label="${t('下一个未解决的冲突')}"]`,
  )!
  for (const file of status.conflicts) {
    expect(preview.mock.calls.at(-1)?.[1]).toBe(file.path)
    await click(next)
  }
  expect(next.getAttribute('aria-disabled')).toBe('true')
  expect(preview).toHaveBeenCalledTimes(4)
  const pending = preview.mock.calls.at(-1)![2]
  await click(fileRow(host.querySelectorAll('[role="listbox"]')[1], 'c.txt'))
  await act(async () => finish(data))
  expect(api.gitCancelRead).toHaveBeenCalledWith(pending)
  expect(host.querySelector('[data-conflict-block]')).toBeNull()
  expect(host.textContent).toContain(t('冲突内容已处理，待标记已解决'))
  status = { ...status, conflicts: [status.conflicts[2]] }
  await act(async () => useGit.getState().refresh(repository, true))
  expect(next.isConnected).toBe(false)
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

it('loads the three index stages only on request, keeps conflict controls and cancels obsolete reads', async () => {
  status = { ...blank(), conflicts: [{ path: 'file.txt', status: 'UU' }] }
  const stages = {
    base: 'a\nold\nb\n',
    ours: 'a\ncurrent\nb\n',
    theirs: 'a\nincoming\nb\n' + 'tail\n'.repeat(1000),
    truncated: false,
  }
  let finish!: (value: typeof stages) => void
  const read = vi
    .spyOn(api, 'gitConflictStages')
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    .mockResolvedValue(stages)
  const resolve = vi.spyOn(api, 'gitResolveConflict').mockResolvedValue(undefined)
  await act(async () => {
    await import('./GitConflictStages')
  })
  await render()
  const toggle = () =>
    host.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${t('三方对比')}"]`)!
  expect(toggle().getAttribute('aria-checked')).toBe('false')
  expect(read).not.toHaveBeenCalled()
  await click(toggle())
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
  await click(toggle())
  expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[0][2])
  await act(async () => finish(stages))
  expect(host.querySelector('.git-stage-comparison')).toBeNull()
  await click(toggle())
  expect(toggle().getAttribute('aria-checked')).toBe('true')
  expect(
    host.querySelector('.git-stage-columns [data-stage=base] [data-edited]')?.textContent,
  ).toBe('old')
  expect(
    host.querySelector('.git-stage-columns [data-stage=ours] [data-edited]')?.textContent,
  ).toBe('current')
  expect(
    host.querySelector('.git-stage-columns [data-stage=theirs] [data-edited]')?.textContent,
  ).toBe('incoming')
  expect(host.querySelectorAll('.git-stage-line').length).toBeLessThan(150)
  expect(host.querySelector('[data-conflict-block]')).not.toBeNull()
  await click(host.querySelector(`button[aria-label="${t('下一处差异')}"]`))
  expect(host.querySelector('.git-stage-head')?.textContent).toContain('2/2')
  expect(read).toHaveBeenCalledTimes(2)
  expect(resolve).not.toHaveBeenCalled()
  await click(host.querySelector('[data-conflict-block] button:last-child'))
  expect(resolve).toHaveBeenCalledWith(repository, 'file.txt', 'both', {
    id: 'block',
    fingerprint: 'current',
  })
})

it('distinguishes missing index sides from empty files and drops unsafe stage snapshots on refresh', async () => {
  status = { ...blank(), conflicts: [{ path: 'file.txt', status: 'AA' }] }
  vi.spyOn(api, 'gitConflictStages')
    .mockResolvedValueOnce({ base: null, ours: '', theirs: 'new text', truncated: false })
    .mockResolvedValue({ base: null, ours: null, theirs: null, truncated: true })
  await render()
  await click(host.querySelector(`[role="switch"][aria-label="${t('三方对比')}"]`))
  await vi.waitFor(() =>
    expect(host.querySelector('.git-stage-columns [data-stage=base]')?.textContent).toBe(
      t('该版本缺少文件'),
    ),
  )
  expect(host.querySelector('.git-stage-columns [data-stage=ours]')?.textContent).toBe(
    t('git.conflictEmpty'),
  )
  await act(async () => useTabs.getState().bump(repository))
  expect(host.querySelector('.git-stage-comparison')).toBeNull()
  expect(host.textContent).toContain(t('diff.previewSkipped'))
  expect(host.querySelector('[data-conflict-block]')).not.toBeNull()
})

it.each([true, false])(
  'opens file and line history from either workspace diff side (staged %s)',
  async (staged) => {
    const rel = 'file.ts'
    status = { ...blank(), [staged ? 'staged' : 'changes']: [{ path: rel, status: 'M' }] }
    const read = vi
      .spyOn(api, 'gitLineHistory')
      .mockResolvedValue({ commits: [], truncated: false })
    const fileTool = vi.fn()
    window.addEventListener('gitgt:file-tool', fileTool)
    const context = async (target: Element) =>
      act(async () => target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
    const action = (name: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
        (el) => el.textContent === name,
      )!
    await import('./LineHistoryDialog')
    try {
      await render()
      for (const side of ['old', 'new']) {
        const cell = host.querySelector(`[data-diff-text][data-diff-side="${side}"]`)!
        await context(cell)
        await click(action(t('文件历史')))
        expect(fileTool.mock.calls.at(-1)?.[0].detail).toMatchObject({
          root: repository,
          rel,
          revision: staged && side === 'old' ? status.head : null,
        })
        await context(cell)
        await click(action(t('行历史')))
        const source =
          staged && side === 'old'
            ? { kind: 'commit', sha: status.head }
            : { kind: staged || side === 'old' ? 'index' : 'working', expected: side }
        expect(read).toHaveBeenLastCalledWith(
          { root: repository, rel, line: 1, source },
          expect.any(String),
        )
        await click(host.querySelector('[role=dialog] header button'))
      }
      await context(fileRow(host.querySelectorAll('[role=listbox]')[staged ? 0 : 1], rel))
      const prompt = vi.spyOn(useUi.getState(), 'prompt').mockResolvedValue('12')
      await click(action(t('行历史')))
      expect(prompt).toHaveBeenCalledWith(expect.objectContaining({ value: '1' }))
      expect(read).toHaveBeenLastCalledWith(
        {
          root: repository,
          rel,
          line: 12,
          source: { kind: staged ? 'index' : 'working', expected: undefined },
        },
        expect.any(String),
      )
    } finally {
      window.removeEventListener('gitgt:file-tool', fileTool)
    }
  },
)
