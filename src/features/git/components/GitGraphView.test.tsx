import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitGraphView } from './GitGraphView'
import { api, type GitGraphDetail, type GitGraphLabel, type GitGraphPage } from '../lib/ipc'
import { copyText } from '../lib/clipboard'
import { useWorkspace } from '../store/workspace'
import { useGit } from '../store/git'
import { useSettings } from '../store/settings'
import {
  gitGraphNavigation,
  gitGraphJumpTargets,
  jumpToGitCommit,
  previewGitBranch,
} from '../lib/gitGraphState'
import { graphLaneX } from '../lib/gitGraphLayout'
import { t } from '../i18n'
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))
vi.mock('../lib/clipboard', () => ({ copyText: vi.fn() }))
vi.mock('./GitHistoryDialogs', () => ({
  GitHistoryDialogs: ({ onChanged, onClose }: { onChanged: () => void; onClose: () => void }) => (
    <button
      data-complete-checkout
      onClick={() => {
        onChanged()
        onClose()
      }}
    >
      Complete checkout
    </button>
  ),
}))
it('keeps graph order aligned and announces bounded graph omissions', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/oldest-first-test'
  const longBranch = `feature/${'wide-menu-branch-name-'.repeat(3)}tail`
  const sideParents = Array.from({ length: 24 }, (_, index) => `side-${index}`)
  gitGraphNavigation.set(root, {
    scope: 'branch',
    branch: longBranch,
    returnBranch: '',
    remote: false,
    tags: false,
    tagMode: 'none',
    ascending: false,
    search: '',
    selected: '',
    offset: 240,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'History', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  const commits = Array.from({ length: 8 }, (_, index) => ({
    sha: String(index + 1).padEnd(40, '0'),
    parents:
      index === 0
        ? [String(index + 2).padEnd(40, '0'), ...sideParents]
        : index < 7
          ? [String(index + 2).padEnd(40, '0')]
          : [],
    subject: `commit-${index}`,
    author: 'Author',
    email: 'author@example.invalid',
    time: 1000 - index,
    ...(index === 0 ? { parentsTruncated: true } : {}),
  }))
  const page: GitGraphPage = {
    commits,
    refs: [],
    head: commits[0].sha,
    branch: 'main',
    snapshot: 'oldest-first',
    offset: 0,
    hasMore: false,
    branches: [longBranch, 'main'],
    sources: ['origin', 'upstream'],
    total: 8,
  }
  let resolveAscendingPage: ((page: GitGraphPage) => void) | undefined
  let resolveDescendingPage: ((page: GitGraphPage) => void) | undefined
  let resolveFilterPage: ((page: GitGraphPage) => void) | undefined
  let deferDescendingPage = false
  let deferFilterPage = false
  const ascendingPage = { ...page, commits: [...commits].reverse() }
  vi.spyOn(api, 'gitGraphPage').mockImplementation(async (_root, _id, query) => {
    if (query.search && deferFilterPage) {
      deferFilterPage = false
      return await new Promise<GitGraphPage>((resolve) => {
        resolveFilterPage = resolve
      })
    }
    if (query.ascending) {
      return await new Promise<GitGraphPage>((resolve) => {
        resolveAscendingPage = resolve
      })
    }
    if (deferDescendingPage) {
      deferDescendingPage = false
      return await new Promise<GitGraphPage>((resolve) => {
        resolveDescendingPage = resolve
      })
    }
    return page
  })
  vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(page)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => ({
    ...(commits.find((commit) => commit.sha === sha) ?? { ...commits[0], sha }),
    body: '',
    authorTime: 1000,
    labels: [],
    labelsTruncated: false,
  }))
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} />))
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphPage).toHaveBeenCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ offset: 240 }),
        ),
      ),
    )
    const graphLayer = host.querySelector<HTMLElement>('[data-git-graph-clip]')!
    const firstGraphSvg = graphLayer.querySelector<SVGSVGElement>('svg[data-git-graph]')!
    expect(firstGraphSvg.getAttribute('width')).toBe('306')
    expect(host.querySelectorAll('svg[data-git-graph]')).toHaveLength(1)
    expect(firstGraphSvg.querySelectorAll('[data-git-graph-row]')).toHaveLength(8)
    const graphTruncated = host.querySelector<HTMLElement>('[data-git-graph-truncated]')!
    expect(graphTruncated.getAttribute('role')).toBe('status')
    expect(graphTruncated.getAttribute('aria-label')).toBe(t('git.graph.pathsTruncated'))
    expect(graphTruncated.title).toBe(t('git.graph.pathsTruncated'))
    const graphHeader = host.querySelector<HTMLElement>('[data-git-graph-header]')!
    expect(graphLayer.getAttribute('aria-hidden')).toBe('true')
    expect(graphLayer.classList.contains('absolute')).toBe(true)
    expect(graphLayer.classList.contains('z-0')).toBe(true)
    expect(graphLayer.style.overflow).toBe('hidden')
    expect(graphHeader.classList.contains('z-30')).toBe(true)
    expect(graphHeader.classList.contains('isolate')).toBe(true)
    expect(graphHeader.style.isolation).toBe('isolate')
    expect(graphHeader.style.backgroundColor).toBe('var(--c-panel)')
    expect(Number(graphHeader.style.zIndex)).toBeGreaterThan(Number(graphLayer.style.zIndex || 0))
    expect(graphHeader.style.zIndex).toBe('30')
    expect(graphHeader.style.backgroundColor).toBe('var(--c-panel)')
    expect(
      [...firstGraphSvg.querySelectorAll('path')].some((path) =>
        path.getAttribute('d')?.includes(`${graphLaneX(sideParents.length)} `),
      ),
    ).toBe(true)
    const sourcePicker = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.settings.remoteName')}"]`,
    )!
    const scopePicker = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.graph')}"]`,
    )!
    const tagsFilter = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.tags')}"]`,
    )!
    const densityPicker = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.density')}"]`,
    )!
    expect(
      sourcePicker.compareDocumentPosition(scopePicker) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      tagsFilter.compareDocumentPosition(densityPicker) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const scopePickerClass = scopePicker.className
    await act(async () => scopePicker.click())
    const scopeMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    expect(scopeMenu.style.width).toBe('400px')
    expect(scopePicker.className).toBe(scopePickerClass)
    const longBranchOption = [...scopeMenu.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.title === longBranch,
    )!
    expect(longBranchOption).toBeTruthy()
    expect(longBranchOption.querySelector<HTMLElement>('.truncate')?.title).toBe(longBranch)
    await act(async () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    )
    const locate = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.locateCurrent')}"]`,
    )
    const top = host.querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.top')}"]`)
    expect(top?.previousElementSibling).toBe(locate)
    const newest = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.newest')}"]`,
    )!
    expect(newest).not.toBeNull()
    expect(newest.parentElement?.textContent).toContain(t('git.graph.date'))
    expect(newest.parentElement?.getAttribute('aria-sort')).toBe('descending')
    expect(newest.parentElement?.classList.contains('relative')).toBe(true)
    expect(newest.classList.contains('absolute')).toBe(true)
    expect(newest.classList.contains('inset-0')).toBe(true)
    expect(newest.querySelector('svg path')?.getAttribute('d')).toBe(
      'M12 19V5M5.5 11.5 12 5l6.5 6.5',
    )
    const historyRows = () =>
      [...host.querySelectorAll<HTMLElement>('[role="row"][aria-selected]')].map((row) =>
        row.children[2]?.textContent?.trim(),
      )
    const graphRows = () =>
      [...host.querySelectorAll<SVGElement>('[data-git-graph-row]')].map((row) =>
        row.getAttribute('data-git-graph-row'),
      )
    const graphPaths = () =>
      [...host.querySelectorAll<SVGPathElement>('[data-git-graph-path]')].map((path) =>
        path.getAttribute('d'),
      )
    const sortLoading = () => host.querySelector('[data-git-graph-sort-loading]')
    const originalRows = historyRows()
    const originalGraphRows = graphRows()
    const originalGraphPaths = graphPaths()
    expect(sortLoading()).toBeNull()
    await act(async () => newest.click())
    expect(sortLoading()).not.toBeNull()
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphPage).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ ascending: true, offset: 0 }),
        ),
      ),
    )
    expect(historyRows()).toEqual(originalRows)
    expect(graphRows()).toEqual(originalGraphRows)
    expect(graphPaths()).toEqual(originalGraphPaths)
    expect(resolveAscendingPage).toBeDefined()
    await act(async () => {
      resolveAscendingPage!(ascendingPage)
    })
    await act(async () => {
      await vi.waitFor(() =>
        expect(graphRows()).toEqual([...commits].reverse().map((commit) => commit.sha)),
      )
    })
    await act(async () => vi.waitFor(() => expect(sortLoading()).toBeNull()))
    expect(historyRows()).not.toEqual(originalRows)
    expect(historyRows()).toEqual([...commits].reverse().map((commit) => commit.sha.slice(0, 8)))
    expect(host.querySelector('.git-graph-result-enter')).not.toBeNull()
    const oldest = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.oldest')}"]`,
    )!
    expect(oldest.parentElement?.getAttribute('aria-sort')).toBe('ascending')
    expect(oldest.querySelector('svg path')?.getAttribute('d')).toBe(
      'M12 5v14M5.5 12.5 12 19l6.5-6.5',
    )
    await act(async () =>
      oldest.parentElement?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 50 }),
      ),
    )
    const newestOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]'),
    ].find((button) => button.textContent?.trim() === t('git.graph.newest'))!
    expect(newestOption).toBeTruthy()
    const oldestOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]'),
    ].find((button) => button.textContent?.trim() === t('git.graph.oldest'))!
    expect(newestOption.getAttribute('aria-pressed')).toBe('false')
    expect(oldestOption.getAttribute('aria-pressed')).toBe('true')
    expect(newestOption.querySelector('svg path')?.getAttribute('d')).toBe(
      'M12 19V5M5.5 11.5 12 5l6.5 6.5',
    )
    expect(oldestOption.querySelector('svg path')?.getAttribute('d')).toBe(
      'M12 5v14M5.5 12.5 12 19l6.5-6.5',
    )
    const oldestRows = historyRows()
    const oldestGraphRows = graphRows()
    const oldestGraphPaths = graphPaths()
    deferDescendingPage = true
    await act(async () => newestOption.click())
    expect(sortLoading()).not.toBeNull()
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphPage).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ ascending: false, offset: 0 }),
        ),
      ),
    )
    expect(historyRows()).toEqual(oldestRows)
    expect(graphRows()).toEqual(oldestGraphRows)
    expect(graphPaths()).toEqual(oldestGraphPaths)
    expect(resolveDescendingPage).toBeDefined()
    await act(async () => resolveDescendingPage!(page))
    await act(async () => {
      await vi.waitFor(() => expect(graphRows()).toEqual(commits.map((commit) => commit.sha)))
    })
    await act(async () => vi.waitFor(() => expect(sortLoading()).toBeNull()))
    expect(historyRows()).toEqual(commits.map((commit) => commit.sha.slice(0, 8)))
    const densityIcons: string[] = [densityPicker.querySelector('svg')!.innerHTML]
    for (const label of [t('git.graph.compact'), t('git.graph.comfortable')]) {
      const trigger = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.graph.density')}"]`,
      )!
      await act(async () => trigger!.click())
      const option = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
        (button) => button.textContent?.trim() === label,
      )!
      await act(async () => option.click())
      const nextTrigger = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.graph.density')}"]`,
      )!
      densityIcons.push(nextTrigger.querySelector('svg')!.innerHTML)
    }
    expect(new Set(densityIcons).size).toBe(3)
    expect(densityIcons[2]).toContain('M9 5h11M9 12h11M9 19h11')
    expect(densityIcons[2]).not.toContain('M4 9h5V4M20 15h-5v5')

    const searchInput = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.graph.search')}"]`,
    )!
    const filteredLoading = () => host.querySelector('[data-git-graph-filter-loading]')
    const residentRows = historyRows()
    const residentGraphRows = graphRows()
    const residentGraphPaths = graphPaths()
    deferFilterPage = true
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        searchInput,
        'filtered-only',
      )
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(filteredLoading()).not.toBeNull()
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphPage).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ search: 'filtered-only' }),
        ),
      ),
    )
    expect(historyRows()).toEqual(residentRows)
    expect(graphRows()).toEqual(residentGraphRows)
    expect(graphPaths()).toEqual(residentGraphPaths)
    expect(
      [...host.querySelectorAll<SVGPathElement>('[data-git-graph-path]')].every(
        (path) => !path.hasAttribute('stroke-dasharray'),
      ),
    ).toBe(true)
    expect(resolveFilterPage).toBeDefined()
    const filteredPage = { ...page, commits: [commits[0]], total: 1 }
    await act(async () => resolveFilterPage!(filteredPage))
    await act(async () => vi.waitFor(() => expect(graphRows()).toEqual([commits[0].sha])))
    await act(async () => vi.waitFor(() => expect(filteredLoading()).toBeNull()))
    expect(historyRows()).toEqual([commits[0].sha.slice(0, 8)])
    expect(host.querySelector('.git-graph-result-enter')).not.toBeNull()
    expect(
      [...host.querySelectorAll<SVGPathElement>('[data-git-graph-path]')].some(
        (path) => path.getAttribute('stroke-dasharray') === '3 2',
      ),
    ).toBe(true)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useSettings.getState().patch({ graphDensity: 'default' })
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
it('shows commit metadata immediately and reads files before the detail body resolves', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/history-selection-test'
  const commits = [
    {
      sha: '1'.repeat(40),
      parents: ['3'.repeat(40)],
      subject: 'first commit',
      author: 'Author',
      email: 'author@example.invalid',
      time: 2000,
    },
    {
      sha: '2'.repeat(40),
      parents: ['1'.repeat(40)],
      subject: 'second commit',
      author: 'Author',
      email: 'author@example.invalid',
      time: 1000,
    },
  ]
  const page: GitGraphPage = {
    commits,
    refs: [],
    head: commits[0].sha,
    branch: 'main',
    snapshot: 'history-selection',
    offset: 0,
    hasMore: false,
    branches: ['main'],
    sources: [],
    total: commits.length,
  }
  gitGraphNavigation.set(root, {
    scope: 'current',
    branch: '',
    returnBranch: '',
    remote: false,
    tags: false,
    tagMode: 'none',
    ascending: false,
    search: '',
    selected: commits[0].sha,
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'History', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  let resolveDetail!: (detail: GitGraphDetail) => void
  const pendingDetail = new Promise<GitGraphDetail>((resolve) => {
    resolveDetail = resolve
  })
  let resolveFiles!: (page: { files: { path: string; status: string }[]; hasMore: boolean }) => void
  const pendingFiles = new Promise<{ files: { path: string; status: string }[]; hasMore: boolean }>(
    (resolve) => {
      resolveFiles = resolve
    },
  )
  vi.spyOn(api, 'gitGraphPage').mockResolvedValue(page)
  vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(page)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) =>
    sha === commits[1].sha
      ? pendingDetail
      : {
          ...commits[0],
          body: '',
          authorTime: commits[0].time,
          labels: [],
          labelsTruncated: false,
        },
  )
  vi.spyOn(api, 'gitGraphFiles').mockImplementation(async (_root, _id, sha) =>
    sha === commits[1].sha ? pendingFiles : { files: [], hasMore: false },
  )
  vi.spyOn(api, 'gitGraphDiff').mockResolvedValue({
    patch: 'new diff',
    binary: false,
    truncated: false,
  })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} />))
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphDetail).toHaveBeenCalledWith(
          root,
          expect.any(String),
          commits[0].sha,
          true,
        ),
      ),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphFiles).toHaveBeenCalledWith(
          root,
          expect.any(String),
          commits[0].sha,
          commits[0].parents[0],
          0,
          expect.any(Number),
        ),
      ),
    )
    const row = [...host.querySelectorAll<HTMLElement>('[role="row"][aria-selected]')].find(
      (item) => item.textContent?.includes(commits[1].subject),
    )!
    expect(row).toBeTruthy()
    await act(async () => row.click())

    expect(host.textContent).toContain(commits[1].subject)
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphDetail).toHaveBeenCalledWith(
          root,
          expect.any(String),
          commits[1].sha,
          true,
        ),
      ),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphFiles).toHaveBeenCalledWith(
          root,
          expect.any(String),
          commits[1].sha,
          commits[1].parents[0],
          0,
          expect.any(Number),
        ),
      ),
    )
    expect(api.gitGraphDetail).toHaveBeenCalledWith(root, expect.any(String), commits[1].sha, true)

    await act(async () =>
      resolveFiles({ files: [{ path: 'later.ts', status: 'M' }], hasMore: false }),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphDiff).toHaveBeenCalledWith(
          root,
          expect.any(String),
          commits[1].sha,
          commits[1].parents[0],
          'later.ts',
        ),
      ),
    )

    await act(async () =>
      resolveDetail({
        ...commits[1],
        body: 'loaded body',
        authorTime: commits[1].time,
        labels: [],
        labelsTruncated: false,
      }),
    )
    await act(async () => vi.waitFor(() => expect(host.textContent).toContain('loaded body')))
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useSettings.getState().patch({ graphDensity: 'default' })
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
it('keeps history position after detached checkout and omits the return-branch button', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/history-test'
  gitGraphNavigation.set(root, {
    scope: 'current',
    branch: '',
    returnBranch: 'main',
    remote: false,
    tags: false,
    tagMode: 'none',
    ascending: false,
    search: '',
    selected: '',
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'History', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  const commits = Array.from({ length: 32 }, (_, i) => ({
    sha: String(i + 1).padStart(40, '0'),
    parents: i < 31 ? [String(i + 2).padStart(40, '0')] : [],
    subject: `subject-${i}`,
    author: 'Author',
    email: 'author@example.invalid',
    time: 1000 - i,
  }))
  let page: GitGraphPage = {
    commits,
    refs: [],
    head: commits[0].sha,
    branch: 'main',
    snapshot: 'initial',
    offset: 0,
    hasMore: false,
    branches: ['main'],
    total: 32,
  }
  vi.spyOn(api, 'gitGraphPage').mockImplementation(async () => page)
  vi.spyOn(api, 'gitGraphLocate').mockImplementation(async () => page)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => ({
    ...(commits.find((c) => c.sha === sha) ?? { ...commits[0], sha }),
    body: '',
    authorTime: 1000,
    labels: [],
    labelsTruncated: false,
  }))
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(api.gitGraphPage).toHaveBeenCalled()))
    const table = host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!
    table.scrollTop = 280
    await act(async () => table.dispatchEvent(new Event('scroll')))
    const row = [...host.querySelectorAll<HTMLElement>('[role="row"]')].find((el) =>
      el.textContent?.includes('subject-10'),
    )!
    await act(async () => {
      row.click()
      row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    page = { ...page, head: commits[20].sha, branch: '', snapshot: 'detached' }
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-complete-checkout]')!.click(),
    )
    await act(async () => vi.waitFor(() => expect(api.gitGraphLocate).toHaveBeenCalled()))
    expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      expect.any(Object),
      commits[10].sha,
    )
    expect(table.scrollTop).toBe(280)
    expect(
      [...host.querySelectorAll('button')].some((button) =>
        button.textContent?.startsWith('Return to'),
      ),
    ).toBe(false)
    expect(host.querySelector('[title="HEAD"]')).not.toBeNull()
    const reads = vi.mocked(api.gitGraphLocate).mock.calls.length
    await act(async () => jumpToGitCommit(root, commits[4].sha))
    expect(vi.mocked(api.gitGraphLocate).mock.calls.length).toBe(reads)
    const missing = 'a'.repeat(40),
      excluded = 'b'.repeat(40)
    vi.mocked(api.gitGraphLocate).mockImplementation(async (_root, _id, query, sha) => {
      if (sha === missing || (sha === excluded && query.scope !== 'all')) return null
      // A successful location returns a page containing the located commit.
      return sha === excluded
        ? { ...page, commits: [...page.commits, { ...commits[5], sha: excluded }], total: 33 }
        : page
    })
    await act(async () => jumpToGitCommit(root, missing))
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'all', search: '' }),
          missing,
        ),
      ),
    )
    await act(async () => jumpToGitCommit(root, excluded))
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'all', search: '' }),
          excluded,
        ),
      ),
    )
    expect(
      vi
        .mocked(api.gitGraphLocate)
        .mock.calls.some((call) => call[2].scope === 'current' && call[3] === excluded),
    ).toBe(true)
    await act(async () =>
      vi.waitFor(() =>
        expect(
          vi
            .mocked(api.gitGraphLocate)
            .mock.calls.filter((call) => call[2].scope === 'all' && call[3] === excluded).length,
        ).toBe(1),
      ),
    )
    expect(table.scrollTop).toBeGreaterThan(0)
    expect(host.textContent).not.toContain('Current filters exclude')
    expect(
      host.querySelector(`[aria-label="${t('git.graph.tags')}"]`)?.getAttribute('aria-checked'),
    ).toBe('false')
    const input = host.querySelector<HTMLInputElement>('input[maxlength="512"]')!
    const visibleRows = () =>
      [...host.querySelectorAll('[role="row"]')].map((row) => row.textContent)
    const beforeFilter = visibleRows()
    expect(beforeFilter.length).toBeGreaterThan(0)
    let completeFilter!: (value: GitGraphPage) => void
    vi.mocked(api.gitGraphPage).mockReturnValueOnce(
      new Promise((resolve) => {
        completeFilter = resolve
      }),
    )
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'main tip',
      )
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphPage).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'all', search: 'main tip' }),
        ),
      ),
    )
    expect(visibleRows()).toEqual(beforeFilter)
    await act(async () => completeFilter(page))
    const followed = 'e'.repeat(40)
    vi.mocked(api.gitGraphLocate).mockImplementation(async (_root, _id, query) =>
      query.search
        ? null
        : { ...page, commits: [...page.commits, { ...commits[8], sha: followed }] },
    )
    await act(async () => jumpToGitCommit(root, followed, true))
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'all', search: '' }),
          followed,
        ),
      ),
    )
    expect(input.value).toBe('')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
it('uses a located page lane seed instead of restarting its graph at lane zero', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/graph-middle-page-seed'
  const head = 'f'.repeat(40)
  const branchTip = 'a'.repeat(40)
  const target = 'b'.repeat(40)
  const parent = 'c'.repeat(40)
  const initial: GitGraphPage = {
    commits: [
      {
        sha: head,
        parents: [],
        subject: 'head',
        author: 'Demo',
        email: 'demo@example.invalid',
        time: 1000,
      },
    ],
    refs: [],
    head,
    branch: 'main',
    baseline: head,
    snapshot: 'initial',
    offset: 0,
    hasMore: true,
    branches: ['main'],
    total: 1500,
  }
  const middle: GitGraphPage = {
    ...initial,
    commits: [
      {
        sha: target,
        parents: [parent],
        subject: 'located middle commit',
        author: 'Demo',
        email: 'demo@example.invalid',
        time: 500,
      },
    ],
    layoutSeed: [{ sha: branchTip, parents: [target] }],
    offset: 1000,
    hasMore: true,
  }
  gitGraphNavigation.set(root, {
    scope: 'all',
    branch: '',
    returnBranch: '',
    remote: true,
    ascending: false,
    search: '',
    selected: '',
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'History', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  vi.spyOn(api, 'gitGraphPage').mockResolvedValue(initial)
  const locate = vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(middle)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => ({
    ...(middle.commits.find((commit) => commit.sha === sha) ?? middle.commits[0]),
    body: '',
    authorTime: 500,
    labels: [],
    labelsTruncated: false,
  }))
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(api.gitGraphPage).toHaveBeenCalled()))
    await act(async () => jumpToGitCommit(root, target))
    await act(async () =>
      vi.waitFor(() =>
        expect(locate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ includeLayoutSeed: true }),
          target,
        ),
      ),
    )
    const node = await vi.waitFor(() => {
      const found = host.querySelector<SVGCircleElement>(`circle[data-git-sha="${target}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    expect(node.getAttribute('data-git-lane')).toBe('1')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
it('locates a nonresident detached HEAD when selecting Current branch without switching branches', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/detached-current-filter'
  const commits = Array.from({ length: 32 }, (_, i) => ({
    sha: String(i + 1).padStart(40, '0'),
    parents: i < 31 ? [String(i + 2).padStart(40, '0')] : [],
    subject: `detached-${i}`,
    author: 'Demo',
    email: 'demo@example.invalid',
    time: 1000 - i,
  }))
  const head = commits[25].sha
  const page: GitGraphPage = {
    commits: commits.slice(0, 20),
    refs: [],
    head,
    branch: '',
    snapshot: 'detached',
    offset: 0,
    hasMore: true,
    branches: ['main'],
    total: 32,
  }
  gitGraphNavigation.set(root, {
    scope: 'all',
    branch: '',
    returnBranch: 'main',
    remote: false,
    ascending: false,
    search: '',
    selected: commits[0].sha,
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Demo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  vi.spyOn(api, 'gitGraphPage').mockResolvedValue(page)
  const locate = vi.spyOn(api, 'gitGraphLocate').mockResolvedValue({
    ...page,
    offset: 20,
    commits: commits.slice(20),
    hasMore: false,
  })
  const checkout = vi.spyOn(api, 'gitCheckout')
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => ({
    ...commits.find((commit) => commit.sha === sha)!,
    body: '',
    authorTime: 1000,
    labels: [],
    labelsTruncated: false,
  }))
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(host.textContent).toContain('detached-0')))
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.graph.graph')}"]`)!.click(),
    )
    const current = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ).find((button) => button.textContent === t('git.graph.current'))!
    await act(async () => current.click())
    await act(async () =>
      vi.waitFor(() =>
        expect(locate).toHaveBeenCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'current', branch: null }),
          head,
        ),
      ),
    )
    await act(async () =>
      vi.waitFor(() => expect(host.querySelector('[title="HEAD"]')).not.toBeNull()),
    )
    expect(locate).toHaveBeenCalledOnce()
    expect(host.querySelector('[aria-selected="true"]')?.textContent).toContain('detached-25')
    expect(checkout).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('copies only rendered graph labels and shows every reference for the selected SHA', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/graph-label-copy'
  const commit = {
    sha: 'a'.repeat(40),
    parents: [],
    subject: 'labeled commit',
    author: 'Author',
    email: 'author@example.invalid',
    time: 1000,
  }
  const page: GitGraphPage = {
    commits: [commit],
    refs: [
      { name: 'main', kind: 'local', sha: commit.sha },
      { name: 'topic/release', kind: 'local', sha: commit.sha },
      { name: 'origin/main', kind: 'remote', sha: commit.sha },
      { name: 'v1', kind: 'tag', sha: commit.sha },
    ],
    head: commit.sha,
    baseline: commit.sha,
    branch: 'main',
    snapshot: 'labels',
    offset: 0,
    hasMore: false,
    branches: ['main'],
    sources: ['origin'],
    total: 1,
  }
  const allLabels: GitGraphLabel[] = [
    { name: 'HEAD', kind: 'head' },
    { name: 'main', kind: 'local' },
    { name: 'topic/release', kind: 'local' },
    { name: 'origin/HEAD', kind: 'remote' },
    { name: 'origin/main', kind: 'remote' },
    { name: 'v1', kind: 'tag' },
    { name: 'origin/v2', kind: 'remote-tag' },
  ]
  useWorkspace.setState({
    roots: [{ id: root, name: 'Labels', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  vi.spyOn(api, 'gitGraphPage').mockResolvedValue(page)
  vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(page)
  vi.spyOn(api, 'gitGraphDetail').mockResolvedValue({
    ...commit,
    body: '',
    authorTime: 1000,
    labels: allLabels,
    labelsTruncated: false,
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(api.gitGraphPage).toHaveBeenCalled()))
    await act(async () => vi.waitFor(() => expect(host.textContent).toContain(commit.subject)))
    const row = [...host.querySelectorAll<HTMLElement>('[role="row"]')].find((item) =>
      item.textContent?.includes(commit.subject),
    )!
    expect(row.querySelector('[data-git-graph-cell]')).not.toBeNull()
    const graphNode = [...host.querySelectorAll<SVGCircleElement>('circle[data-git-sha]')].find(
      (node) => node.dataset.gitSha === commit.sha,
    )!
    expect(graphNode.dataset.gitLane).toBe('0')
    const localBranchBadges = [...row.querySelectorAll<HTMLElement>('[data-ref-kind="local"]')]
    expect(localBranchBadges.map((badge) => badge.title)).toEqual(['main', 'topic/release'])
    expect(
      new Set(localBranchBadges.map((badge) => badge.style.getPropertyValue('--git-ref-color')))
        .size,
    ).toBe(1)
    await act(async () =>
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 80, clientY: 80 })),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphDetail).toHaveBeenCalledWith(root, expect.any(String), commit.sha, true),
      ),
    )
    const detailLabels = host.querySelector<HTMLElement>('[data-graph-labels]')!
    const referenceTags = [...detailLabels.querySelectorAll<HTMLElement>('[data-graph-label-kind]')]
    expect(referenceTags.map((label) => label.textContent)).toEqual(
      allLabels.map((label) => label.name),
    )
    expect(new Set(referenceTags.map((label) => label.className)).size).toBe(1)
    const copyLabels = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
      (button) => button.textContent?.trim() === t('git.graph.copyShownLabels'),
    )!
    expect(copyLabels).toBeTruthy()
    await act(async () => copyLabels.click())
    expect(copyText).toHaveBeenCalledWith(
      'main topic/release origin/main v1',
      t('git.graph.copyShownLabels'),
    )
    const copyAllReferences = detailLabels.querySelector<HTMLButtonElement>(
      '[data-copy-graph-labels]',
    )!
    await act(async () => copyAllReferences.click())
    expect(copyText).toHaveBeenCalledWith(
      allLabels.map((label) => label.name).join(' '),
      t('git.graph.copyReferences'),
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
it('locates resident commits during a pending page read and restores a deep tab position with one fresh page', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/resident-navigation'
  const commits = Array.from({ length: 50 }, (_, i) => ({
    sha: String(i + 1).padStart(40, '0'),
    parents: [],
    subject: `resident-${i}`,
    author: 'Demo',
    email: 'demo@example.invalid',
    time: 1000 - i,
  }))
  const page: GitGraphPage = {
    commits,
    refs: [
      { name: 'feature', kind: 'local', sha: commits[20].sha },
      { name: 'v1', kind: 'tag', sha: commits[30].sha },
      { name: 'origin/feature', kind: 'remote', sha: commits[30].sha },
    ],
    head: commits[0].sha,
    branch: 'main',
    snapshot: 'stable',
    offset: 1000,
    hasMore: true,
    branches: ['main'],
    sources: ['origin'],
    total: null,
  }
  gitGraphNavigation.set(root, {
    scope: 'all',
    branch: '',
    returnBranch: 'main',
    remote: true,
    ascending: false,
    search: '',
    selected: commits[0].sha,
    offset: 1000,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Demo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  let finish!: (page: GitGraphPage) => void
  const read = vi
    .spyOn(api, 'gitGraphPage')
    .mockResolvedValueOnce(page)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValue(page)
  const locate = vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(page)
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => ({
    ...commits.find((commit) => commit.sha === sha)!,
    body: '',
    authorTime: 1000,
    labels: [],
    labelsTruncated: false,
  }))
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(host.textContent).toContain('resident-0')))
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent === 'Load more')!
        .click(),
    )
    expect(read).toHaveBeenCalledTimes(2)
    const pending = read.mock.calls[1][1]
    await act(async () => previewGitBranch(root, 'feature', 'local'))
    expect(locate).not.toHaveBeenCalled()
    expect(cancel).toHaveBeenCalledWith(pending)
    const table = host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!
    const top = table.scrollTop
    expect(top).toBe(460)
    await act(async () =>
      finish({ ...page, offset: 1050, commits: [{ ...commits[0], subject: 'late discarded' }] }),
    )
    expect(host.textContent).not.toContain('late discarded')
    await act(async () => renderer.render(null))
    expect(gitGraphNavigation.get(root)?.offset).toBe(1000)
    expect(gitGraphNavigation.get(root)?.anchor).toBe(commits[16].sha)
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(read).toHaveBeenCalledTimes(3)))
    expect(read).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      expect.objectContaining({ offset: 1000 }),
    )
    expect(locate).not.toHaveBeenCalled()
    expect(
      host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!.scrollTop,
    ).toBe(top)
    const restoredTable = host
      .querySelector('[role="row"]')!
      .closest<HTMLElement>('.overflow-auto')!
    const scroll = vi.fn((options: ScrollToOptions) => {
      restoredTable.scrollTop = options.top ?? 0
      restoredTable.dispatchEvent(new Event('scroll'))
    })
    Object.defineProperty(restoredTable, 'scrollTo', { value: scroll })
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`[aria-label="${t('git.graph.locateCurrent')}"]`)!
        .click(),
    )
    expect(scroll).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' })
    expect(read).toHaveBeenCalledTimes(3)
    expect(locate).not.toHaveBeenCalled()
    document.documentElement.dataset.reduceMotion = 'true'
    try {
      await act(async () => jumpToGitCommit(root, commits[20].sha))
      expect(scroll).toHaveBeenCalledOnce()
      expect(restoredTable.scrollTop).toBe(460)
    } finally {
      delete document.documentElement.dataset.reduceMotion
    }
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    await act(async () => jumpToGitCommit(root, commits[30].sha))
    expect(scroll).toHaveBeenCalledOnce()
    expect(restoredTable.scrollTop).toBe(740)
    Object.defineProperty(restoredTable, 'scrollHeight', { value: 1000 })
    restoredTable.scrollTop = 800
    let finishNext!: (page: GitGraphPage) => void
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishNext = resolve
        }),
    )
    await act(async () => {
      restoredTable.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 30 }))
      restoredTable.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 30 }))
    })
    expect(read).toHaveBeenCalledTimes(4)
    expect(read).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      expect.objectContaining({ offset: 1050 }),
    )
    await act(async () => finishNext({ ...page, offset: 1050, commits: [], hasMore: false }))
    const tags = host.querySelector<HTMLElement>(`[aria-label="${t('git.graph.tags')}"]`)!
    const beforeFilter = locate.mock.calls.length
    await act(async () => {
      tags.click()
      await vi.waitFor(() => expect(tags.getAttribute('aria-checked')).toBe('false'))
      await vi.waitFor(() => expect(locate.mock.calls.length).toBeGreaterThan(beforeFilter))
    })
    expect(locate).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      expect.any(Object),
      commits[30].sha,
    )
    await act(async () => {
      jumpToGitCommit(root, commits[30].sha, false, { name: 'v1', kind: 'tag' })
    })
    await act(async () => {
      await vi.waitFor(() => expect(tags.getAttribute('aria-checked')).toBe('mixed'))
    })
    const remote = host.querySelector<HTMLElement>(`[aria-label="${t('git.graph.remote')}"]`)!
    await act(async () => {
      remote.click()
      await vi.waitFor(() => expect(remote.getAttribute('aria-checked')).toBe('false'))
    })
    await act(async () => {
      jumpToGitCommit(root, commits[30].sha, false, { name: 'origin/feature', kind: 'remote' })
    })
    await act(async () => {
      await vi.waitFor(() => expect(remote.getAttribute('aria-checked')).toBe('true'))
    })
    expect(tags.getAttribute('aria-checked')).toBe('mixed')
    // A real browser clamps scrolling against the currently rendered content height.
    let clampedTop = restoredTable.scrollTop
    Object.defineProperty(restoredTable, 'scrollTop', {
      configurable: true,
      get: () => clampedTop,
      set: (value: number) => {
        const content = restoredTable.querySelector<HTMLElement>('div.relative[style]')!
        const maximum = Math.max(0, parseFloat(content.style.height) - restoredTable.clientHeight)
        clampedTop = Math.min(maximum, Math.max(0, value))
      },
    })
    const prefix = Array.from({ length: 50 }, (_, index) => ({
      ...commits[0],
      sha: String(index + 200).padStart(40, '0'),
      subject: `new-root-${index}`,
    }))
    locate.mockResolvedValue({ ...page, commits: [...prefix, ...commits] })
    await act(async () => tags.click())
    await act(async () => vi.waitFor(() => expect(restoredTable.scrollTop).toBe(2140)))
    expect(host.querySelector('[role="row"][aria-selected="true"]')?.textContent).toContain(
      'resident-30',
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
