import { comparisonApi } from '../lib/gitComparison'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { currentNotice, currentNoticeAction, clearNotice } from '../../../shared/notice'
import { installTooltips } from '../../../shared/tooltip'
import { GitGraphView } from './GitGraphView'
import { api as shellApi } from '../../../lib/api'
import { normalizePreferences } from '../../../lib/settings'
import { api, type GitGraphDetail, type GitGraphLabel, type GitGraphPage } from '../lib/ipc'
import { copyText } from '../lib/clipboard'
import * as clipboard from '../../../lib/clipboard'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { useGit } from '../store/git'
import { useSettings } from '../store/settings'
import { useTabs } from '../store/tabs'
import {
  gitGraphNavigation,
  gitGraphJumpTargets,
  gitGraphFollowTargets,
  gitGraphJumpRefs,
  jumpToGitCommit,
  queueGitGraphJump,
  previewGitBranch,
  updateGitGraphRemote,
} from '../lib/gitGraphState'
import { notifyRemoteChange } from '../lib/remoteBranches'
import { graphLaneX } from '../lib/gitGraphLayout'
import { budget } from '../lib/memoryBudget'
import { absoluteTime } from '../lib/format'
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
  let resolveRecoveryPage: ((page: GitGraphPage) => void) | undefined
  let deferAscendingPage = false
  let deferDescendingPage = false
  let deferFilterPage = false
  let deferRecoveryPage = false
  let graphChangedAttempts = 0
  const ascendingPage = { ...page, commits: [...commits].reverse() }
  vi.spyOn(api, 'gitGraphPage').mockImplementation(async (_root, _id, query) => {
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
  vi.spyOn(api, 'gitGraphLocate').mockImplementation(async (_root, _id, query) => {
    if (query.ascending && deferAscendingPage) {
      deferAscendingPage = false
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
    if (query.search === 'busy-recovery' && graphChangedAttempts < 2) {
      graphChangedAttempts++
      throw { code: 'git.graphChanged', params: {} }
    }
    if (query.search === 'busy-recovery' && deferRecoveryPage) {
      deferRecoveryPage = false
      return await new Promise<GitGraphPage>((resolve) => {
        resolveRecoveryPage = resolve
      })
    }
    if (query.search === 'no-results') return { ...page, commits: [], total: 0 }
    if (query.search && deferFilterPage) {
      deferFilterPage = false
      return await new Promise<GitGraphPage>((resolve) => {
        resolveFilterPage = resolve
      })
    }
    return page
  })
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
  const hints = new AbortController()
  try {
    await act(async () => renderer.render(<GitGraphView root={root} />))
    expect(host.querySelector(`button[aria-label="${t('git.actions.title')}"]`)).toBeNull()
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
    // Count actual parallel tracks crossing a middle commit, not just the
    // octopus parent's data or the column reserved for its outermost lane.
    const tracks = firstGraphSvg.querySelectorAll(
      `path[data-git-graph-path^="through:${commits[3].sha}:"]`,
    )
    expect(tracks).toHaveLength(sideParents.length)
    expect([...tracks].map((path) => path.getAttribute('d'))).toEqual(
      sideParents.map((_, i) => `M ${graphLaneX(i + 1)} 84 L ${graphLaneX(i + 1)} 112`),
    )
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
    const remoteFilter = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.remote')}"]`,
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
    expect(sourcePicker.querySelector('.text-fg-emphasis')?.textContent).toBe(
      t('git.graph.allSources'),
    )
    await act(async () => sourcePicker.click())
    const sourceMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    expect(sourceMenu.querySelector('.text-fg-emphasis')?.textContent).toBe(
      t('git.graph.allSources'),
    )
    expect(
      [...sourceMenu.querySelectorAll<HTMLButtonElement>('button.text-fg-emphasis-light')].map(
        (option) => option.title,
      ),
    ).toEqual(['origin', 'upstream'])
    await act(async () => sourcePicker.click())
    const scopePickerClass = scopePicker.className
    await act(async () => scopePicker.click())
    const scopeMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    expect(scopeMenu.querySelector('button.text-fg-emphasis')?.getAttribute('title')).toBe(
      t('git.graph.all'),
    )
    expect(scopeMenu.querySelector('button.text-fg-emphasis-light')?.getAttribute('title')).toBe(
      t('git.graph.related'),
    )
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
    expect(top?.nextElementSibling?.getAttribute('aria-label')).toBe(t('git.graph.lockFilters'))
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
    deferAscendingPage = true
    installTooltips(hints.signal)
    newest.dispatchEvent(new Event('pointerover', { bubbles: true }))
    newest.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    newest.focus()
    await act(async () => newest.click())
    expect(sortLoading()).not.toBeNull()
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ ascending: true, offset: 0 }),
          commits[0].sha,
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
    expect(oldest.dataset.tip).toBe(t('git.graph.oldest'))
    oldest.dispatchEvent(
      new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
    )
    expect(oldest.title).toBe(t('git.graph.oldest'))
    hints.abort()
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
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ ascending: false, offset: 0 }),
          commits[0].sha,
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
    const commitId = host.querySelector(`span.font-mono[title="${commits[0].sha}"]`)
    expect(commitId?.textContent).toBe(commits[0].sha.slice(0, 8))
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
    expect(searchInput.getAttribute('aria-busy')).toBe('true')
    expect(filteredLoading()?.closest('.git-history-search')).toBe(searchInput.parentElement)
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ search: 'filtered-only' }),
          expect.any(String),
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
    expect(searchInput.getAttribute('aria-busy')).toBe('false')
    expect(historyRows()).toEqual([commits[0].sha.slice(0, 8)])
    expect(host.querySelector('.git-graph-result-enter')).not.toBeNull()
    expect(
      [...host.querySelectorAll<SVGPathElement>('[data-git-graph-path]')].some(
        (path) => path.getAttribute('stroke-dasharray') === '3 2',
      ),
    ).toBe(true)

    const finishDeferredFilter = async (
      change: () => Promise<void>,
      query: Record<string, unknown>,
      nextPage: GitGraphPage,
    ) => {
      const residentRows = historyRows()
      const residentGraphRows = graphRows()
      const residentGraphPaths = graphPaths()
      const residentPathDashes = [
        ...host.querySelectorAll<SVGPathElement>('[data-git-graph-path]'),
      ].map((path) => path.getAttribute('stroke-dasharray'))
      const previousResult = host.querySelector('.git-graph-result-enter')
      deferFilterPage = true
      await change()
      const status = filteredLoading()
      expect(status).not.toBeNull()
      expect(status?.getAttribute('role')).toBe('status')
      expect(status?.getAttribute('aria-live')).toBe('polite')
      const sourcePicker = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.settings.remoteName')}"]`,
      )!
      expect(
        Boolean(status!.compareDocumentPosition(sourcePicker) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true)
      expect(status?.classList.contains('text-accent')).toBe(true)
      expect(status?.classList.contains('items-center')).toBe(true)
      const spinner = status?.querySelector('[data-git-graph-filter-spinner]')
      expect(spinner?.classList.contains('git-graph-filter-spinner')).toBe(true)
      expect(spinner?.getAttribute('aria-hidden')).toBe('true')
      expect(
        host.querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.remote')}"]`)
          ?.disabled,
      ).toBe(false)
      expect(
        host.querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.tags')}"]`)
          ?.disabled,
      ).toBe(false)
      await act(async () =>
        vi.waitFor(() =>
          expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
            root,
            expect.any(String),
            expect.objectContaining(query),
            expect.any(String),
          ),
        ),
      )
      expect(historyRows()).toEqual(residentRows)
      expect(graphRows()).toEqual(residentGraphRows)
      expect(graphPaths()).toEqual(residentGraphPaths)
      expect(
        [...host.querySelectorAll<SVGPathElement>('[data-git-graph-path]')].map((path) =>
          path.getAttribute('stroke-dasharray'),
        ),
      ).toEqual(residentPathDashes)
      expect(resolveFilterPage).toBeDefined()
      await act(async () => resolveFilterPage!(nextPage))
      await act(async () =>
        vi.waitFor(() => expect(graphRows()).toEqual(nextPage.commits.map((commit) => commit.sha))),
      )
      await act(async () => vi.waitFor(() => expect(filteredLoading()).toBeNull()))
      expect(historyRows()).toEqual(nextPage.commits.map((commit) => commit.sha.slice(0, 8)))
      expect(host.querySelector('.git-graph-result-enter')).not.toBe(previousResult)
    }

    await finishDeferredFilter(
      async () => {
        await act(async () =>
          host
            .querySelector<HTMLButtonElement>(
              `button[aria-label="${t('git.settings.remoteName')}"]`,
            )
            ?.click(),
        )
        const option = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
          (button) => button.textContent?.trim() === 'origin',
        )!
        await act(async () => option.click())
      },
      { remoteSource: 'origin' },
      { ...page, commits: commits.slice(0, 2), total: 2 },
    )
    await finishDeferredFilter(
      async () => act(async () => remoteFilter.click()),
      { remote: true, relatedRemotes: false },
      { ...page, commits: [commits[0]], total: 1 },
    )
    await finishDeferredFilter(
      async () => act(async () => tagsFilter.click()),
      { remoteTags: true },
      { ...page, commits: commits.slice(0, 2), total: 2 },
    )

    const previousResult = host.querySelector('.git-graph-result-enter')
    const recoveryResidentRows = historyRows()
    const recoveryResidentGraphRows = graphRows()
    deferRecoveryPage = true
    await act(async () => useGit.setState({ busy: 'pull' }))
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        searchInput,
        'busy-recovery',
      )
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => vi.waitFor(() => expect(graphChangedAttempts).toBe(2)))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
    const recoveryCalls = () =>
      vi
        .mocked(api.gitGraphLocate)
        .mock.calls.filter(([, , query]) => query.search === 'busy-recovery').length
    expect(useGit.getState().busy).toBe('pull')
    expect(recoveryCalls()).toBe(2)
    expect(filteredLoading()).not.toBeNull()
    expect(historyRows()).toEqual(recoveryResidentRows)
    expect(graphRows()).toEqual(recoveryResidentGraphRows)

    await act(async () => useGit.setState({ busy: null }))
    await act(async () => vi.waitFor(() => expect(recoveryCalls()).toBe(3)))
    expect(resolveRecoveryPage).toBeDefined()
    expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      expect.objectContaining({ search: 'busy-recovery' }),
      commits[0].sha,
    )
    expect(filteredLoading()).not.toBeNull()
    const recoveredPage = { ...page, commits: commits.slice(0, 2), total: 2 }
    await act(async () => resolveRecoveryPage!(recoveredPage))
    await act(async () =>
      vi.waitFor(() => expect(graphRows()).toEqual(commits.slice(0, 2).map((item) => item.sha))),
    )
    await act(async () => vi.waitFor(() => expect(filteredLoading()).toBeNull()))
    expect(historyRows()).toEqual(commits.slice(0, 2).map((item) => item.sha.slice(0, 8)))
    expect(host.querySelector('.git-graph-result-enter')).not.toBe(previousResult)

    const clearSearchCalls = vi.mocked(api.gitGraphLocate).mock.calls.length
    const clearSearchButton = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.clearSearch')}"]`,
    )!
    await act(async () => clearSearchButton.click())
    await act(async () =>
      vi.waitFor(() =>
        expect(
          vi
            .mocked(api.gitGraphLocate)
            .mock.calls.slice(clearSearchCalls)
            .some(([, , query, sha]) => query.search === '' && sha === commits[0].sha),
        ).toBe(true),
      ),
    )
    await act(async () => vi.waitFor(() => expect(searchInput.value).toBe('')))

    const setSearchValue = async (value: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          searchInput,
          value,
        )
        searchInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    const locateHeadAfter = async (previousCalls: number) =>
      act(async () =>
        vi.waitFor(() =>
          expect(
            vi
              .mocked(api.gitGraphLocate)
              .mock.calls.slice(previousCalls)
              .some(([, , query, sha]) => query.search === '' && sha === commits[0].sha),
          ).toBe(true),
        ),
      )

    await setSearchValue('no-results')
    await act(async () =>
      vi.waitFor(() =>
        expect(
          vi
            .mocked(api.gitGraphLocate)
            .mock.calls.some(([, , query]) => query.search === 'no-results'),
        ).toBe(true),
      ),
    )
    await act(async () => vi.waitFor(() => expect(historyRows()).toEqual([])))
    const manualClearCalls = vi.mocked(api.gitGraphLocate).mock.calls.length
    await setSearchValue('')
    await locateHeadAfter(manualClearCalls)
    expect(searchInput.value).toBe('')

    const filteredSearchCalls = vi.mocked(api.gitGraphLocate).mock.calls.length
    await setSearchValue('filtered-only')
    await act(async () =>
      vi.waitFor(() =>
        expect(
          vi
            .mocked(api.gitGraphLocate)
            .mock.calls.slice(filteredSearchCalls)
            .some(([, , query]) => query.search === 'filtered-only'),
        ).toBe(true),
      ),
    )
    await act(async () => vi.waitFor(() => expect(filteredLoading()).toBeNull()))
    await act(async () =>
      vi.waitFor(() =>
        expect(host.querySelectorAll('[role="row"][aria-selected]')).not.toHaveLength(0),
      ),
    )
    const resultSha = commits[3].sha
    const resultRow = [...host.querySelectorAll<HTMLElement>('[role="row"][aria-selected]')].find(
      (row) => row.textContent?.includes('commit-3'),
    )!
    expect(resultRow).toBeTruthy()
    const resultLocateCalls = vi.mocked(api.gitGraphLocate).mock.calls.length
    await act(async () => resultRow.click())
    expect(searchInput.value).toBe('filtered-only')
    expect(vi.mocked(api.gitGraphLocate).mock.calls).toHaveLength(resultLocateCalls)
    await act(async () => resultRow.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await act(async () =>
      vi.waitFor(() =>
        expect(
          vi
            .mocked(api.gitGraphLocate)
            .mock.calls.slice(resultLocateCalls)
            .some(([, , query, sha]) => query.search === '' && sha === resultSha),
        ).toBe(true),
      ),
    )
    expect(searchInput.value).toBe('')
  } finally {
    hints.abort()
    await act(async () => renderer.unmount())
    host.remove()
    useSettings.getState().patch({ graphDensity: 'default' })
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps the same commit under the pointer when appending evicts the first history page', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/graph-viewport-eviction'
  useSettings.setState({ graphDensity: 'default' })
  const commit = (index: number) => ({
    sha: String(index + 1).padStart(40, '0'),
    parents: [],
    subject: `commit-${index}`,
    author: 'Author',
    email: 'author@example.invalid',
    time: 1000 - index,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'History', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  vi.spyOn(api, 'gitGraphPage').mockImplementation(async (_root, _id, query) => ({
    commits: Array.from({ length: 50 }, (_, i) => commit(query.offset + i)),
    refs: [],
    head: commit(0).sha,
    branch: 'main',
    snapshot: 'stable',
    offset: query.offset,
    hasMore: query.offset < 150,
    branches: [],
    sources: [],
    total: 200,
  }))
  vi.spyOn(api, 'gitGraphDetail').mockResolvedValue({
    ...commit(0),
    body: '',
    authorTime: 1000,
    labels: [],
    labelsTruncated: false,
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => new Promise((resolve) => window.setTimeout(resolve, 0)))
    expect(host.textContent).toContain('commit-0')
    expect(host.textContent).toContain('1–50')
    const table = host
      .querySelector<HTMLElement>('[data-git-graph-header]')!
      .closest<HTMLElement>('.overflow-auto')!
    const more = async () => {
      const button = [...host.querySelectorAll('button')].find(
        (item) => item.textContent === t('git.graph.more'),
      )!
      await act(async () => button.click())
    }
    await more()
    await more()
    for (const [density, height] of [
      ['compact', 22],
      ['default', 28],
      ['comfortable', 36],
    ] as const) {
      await act(async () => useSettings.setState({ graphDensity: density }))
      await act(async () => {
        table.scrollTop = 100 * height + 5
        table.dispatchEvent(new Event('scroll'))
      })
      const row = table
        .querySelector<HTMLElement>(`[title="${commit(100).sha}"]`)!
        .closest<HTMLElement>('[role="row"]')!
      expect(row.style.height).toBe(height + 'px')
    }
    await more()
    expect(table.scrollTop).toBe(50 * 36 + 5)
    expect(host.textContent).toContain('51–200')
    expect(table.querySelector(`[title="${commit(100).sha}"]`)).not.toBeNull()
    expect(table.querySelector(`[title="${commit(0).sha}"]`)).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    useSettings.setState({ graphDensity: 'default' })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('loads the final history page directly and scrolls the graph viewport to its bottom', async () => {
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

  const root = '/history-bottom-direct'
  const total = 450
  const snapshot = 'history-bottom-snapshot'
  const commitAt = (index: number) => ({
    sha: index.toString(16).padStart(40, '0'),
    parents: index + 1 < total ? [(index + 1).toString(16).padStart(40, '0')] : [],
    subject: `commit-${index}`,
    author: 'Author',
    email: 'author@example.invalid',
    time: total - index,
  })
  const makePage = (offset: number, count: number, hasMore: boolean): GitGraphPage => ({
    commits: Array.from({ length: count }, (_, index) => commitAt(offset + index)),
    refs: [],
    head: commitAt(0).sha,
    branch: 'main',
    snapshot,
    offset,
    hasMore,
    branches: [],
    sources: [],
    total,
  })
  gitGraphNavigation.set(root, {
    scope: 'all',
    branch: '',
    returnBranch: '',
    remote: false,
    tags: false,
    ascending: false,
    search: '',
    selected: commitAt(0).sha,
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'History bottom', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })

  const pageRead = vi.spyOn(api, 'gitGraphPage').mockImplementation(async (_root, _id, query) => {
    if (query.limit === 1 && query.ascending && query.offset === 0 && query.snapshot === null)
      return makePage(0, 1, true)
    if (query.offset === 0) return makePage(0, query.limit, true)
    return makePage(query.offset, Math.min(query.limit, total - query.offset), false)
  })
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => {
    const index = Number.parseInt(sha, 16)
    const commit = commitAt(Number.isFinite(index) ? index : 0)
    return { ...commit, body: '', authorTime: commit.time, labels: [], labelsTruncated: false }
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)

  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} />))
    await act(async () => vi.waitFor(() => expect(pageRead).toHaveBeenCalledOnce()))

    const table =
      host.querySelector<HTMLElement>('[data-git-graph-header]')!.parentElement!.parentElement!
    // One sticky header and a full 200-row page at the default 28px row height.
    Object.defineProperty(table, 'scrollHeight', { configurable: true, value: 28 + 200 * 28 })
    const scrollTo = vi.fn(({ top }: ScrollToOptions) => {
      table.scrollTop = top ?? 0
    })
    Object.defineProperty(table, 'scrollTo', { configurable: true, value: scrollTo })

    const button = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.bottom')}"]`,
    )!
    const initialCalls = pageRead.mock.calls.length
    await act(async () => button.click())

    await act(async () =>
      vi.waitFor(() => {
        const requests = pageRead.mock.calls.slice(initialCalls).map(([, , query]) => query)
        const countQuery = requests.find(
          (query) => query.limit === 1 && query.ascending && query.offset === 0,
        )
        const lastPageQuery = requests.find(
          (query) => query.limit > 1 && query.offset === total - query.limit,
        )
        expect(countQuery).toEqual(
          expect.objectContaining({
            ascending: true,
            offset: 0,
            limit: 1,
            snapshot: null,
            total: null,
            includeLayoutSeed: false,
          }),
        )
        expect(lastPageQuery).toEqual(
          expect.objectContaining({
            ascending: false,
            offset: total - lastPageQuery!.limit,
            snapshot,
            total,
          }),
        )
        expect(requests).toHaveLength(2)
      }),
    )
    const expectedBottom = 28 + 200 * 28 - 200
    await act(async () => vi.waitFor(() => expect(table.scrollTop).toBe(expectedBottom)))
    expect(scrollTo).toHaveBeenCalledWith({ top: expectedBottom, behavior: 'smooth' })
    expect(pageRead.mock.calls.slice(initialCalls)).toHaveLength(2)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
it('shows commit metadata immediately and reads files before the detail body resolves', async () => {
  await import('./GitImagePreview')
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
    sha === commits[1].sha
      ? pendingFiles
      : { files: [{ path: 'before.jpg', status: 'D' }], hasMore: false },
  )
  const compare = vi
    .spyOn(api, 'gitImageComparison')
    .mockImplementation(() => new Promise(() => {}))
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
    await vi.waitFor(() => expect(compare).toHaveBeenCalled())
    expect(compare.mock.calls[0].slice(2, 6)).toEqual([
      'before.jpg',
      commits[0].sha,
      commits[0].parents[0],
      null,
    ])
    expect(api.gitGraphDiff).not.toHaveBeenCalled()
    const row = [...host.querySelectorAll<HTMLElement>('[role="row"][aria-selected]')].find(
      (item) => item.textContent?.includes(commits[1].subject),
    )!
    expect(row).toBeTruthy()
    await act(async () => row.click())

    expect(api.gitCancelRead).toHaveBeenCalledWith(compare.mock.calls[0][1])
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
          false,
          false,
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
    expect(host.querySelector('[data-graph-labels]')).toBeNull()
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
    await act(async () => jumpToGitCommit(root, commits[4].sha, true, undefined, { fresh: true }))
    await act(async () =>
      vi.waitFor(() =>
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.any(Object),
          commits[4].sha,
        ),
      ),
    )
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
    await vi.waitFor(() => expect(gitGraphJumpTargets.has(root)).toBe(false))
    expect(
      host.querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.graph')}"]`)
        ?.textContent,
    ).toContain(t('git.graph.current'))
    expect(
      host.querySelector(`[aria-label="${t('git.graph.remote')}"]`)?.getAttribute('aria-checked'),
    ).toBe('false')
    expect(
      host.querySelector(`[aria-label="${t('git.graph.tags')}"]`)?.getAttribute('aria-checked'),
    ).toBe('false')
    const lock = host.querySelector<HTMLButtonElement>(
      `[aria-label="${t('git.graph.lockFilters')}"]`,
    )!
    expect(lock.getAttribute('aria-pressed')).toBe('false')
    await act(async () => lock.click())
    expect(lock.getAttribute('aria-pressed')).toBe('true')
    expect(lock.querySelector('svg')?.classList.contains('text-accent')).toBe(true)
    for (const key of ['git.graph.graph', 'git.graph.remote', 'git.graph.tags'] as const) {
      expect(host.querySelector<HTMLButtonElement>(`[aria-label="${t(key)}"]`)?.disabled).toBe(true)
    }
    await act(async () => jumpToGitCommit(root, commits[5].sha, false, { name: 'v1', kind: 'tag' }))
    const selection = () => host.querySelector('[role="row"][aria-selected="true"]')?.textContent
    // A previous miss can leave the resident query awaiting a confirmation read.
    await act(async () => new Promise((resolve) => window.setTimeout(resolve, 0)))
    expect(selection()).toContain(commits[5].subject)
    const locate = vi.mocked(api.gitGraphLocate)
    for (const follow of [false, true]) {
      expect(currentNotice()).toBeNull()
      await act(async () => jumpToGitCommit(root, excluded, follow, undefined, { fresh: follow }))
      await act(async () => vi.waitFor(() => expect(gitGraphJumpTargets.has(root)).toBe(false)))
      expect(selection()).toContain(commits[5].subject)
      expect(currentNotice()).toMatchObject({
        message: t('git.graph.unlockHint'),
        kind: 'info',
        mascot: true,
      })
      clearNotice(currentNotice()!.id)
    }
    expect(
      locate.mock.calls.filter((call) => call[3] === excluded).map((call) => call[2].scope),
    ).toEqual(['current', 'current'])
    await act(async () => lock.click())
    expect(lock.getAttribute('aria-pressed')).toBe('false')
    expect(lock.querySelector('svg')?.classList.contains('text-accent')).toBe(false)
    let finishExpansion!: (result: GitGraphPage) => void
    locate
      .mockImplementationOnce(async () => null)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishExpansion = resolve
          }),
      )
    await act(async () => jumpToGitCommit(root, excluded))
    await act(async () => vi.waitFor(() => expect(finishExpansion).toBeDefined()))
    await act(async () => lock.click())
    await act(async () => lock.click())
    await act(async () => finishExpansion({ ...page, commits: [{ ...commits[5], sha: excluded }] }))
    expect(selection()).toContain(commits[5].subject)
    expect(gitGraphJumpTargets.has(root)).toBe(false)
    expect(host.querySelector(`[aria-label="${t('git.graph.graph')}"]`)?.textContent).toContain(
      t('git.graph.current'),
    )
    locate.mockClear()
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
    expect(
      host.querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.graph')}"]`)
        ?.textContent,
    ).toContain(t('git.graph.all'))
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
    vi.mocked(api.gitGraphLocate).mockReturnValueOnce(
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
        expect(api.gitGraphLocate).toHaveBeenLastCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'all', search: 'main tip' }),
          expect.any(String),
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
it('shows a disconnected working row when the selected history excludes HEAD', async () => {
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

  const root = '/dirty-worktree-seeded-head-lane'
  const head = 'f'.repeat(40)
  const sideHeads = Array.from({ length: 63 }, (_, index) => String(index + 10).padStart(40, '0'))
  const commits = sideHeads.map((sha, index) => ({
    sha,
    parents: [],
    subject: `side-${index}`,
    author: 'Demo',
    email: 'demo@example.invalid',
    time: 99 - index,
  }))
  const page: GitGraphPage = {
    commits,
    refs: [{ name: 'origin/uat', kind: 'remote', sha: sideHeads[0] }],
    head,
    branch: 'main',
    baseline: 'different-scope-tip',
    snapshot: 'dirty-head-outside-scope',
    offset: 0,
    hasMore: false,
    branches: ['main'],
    sources: ['origin'],
    total: commits.length,
  }
  gitGraphNavigation.set(root, {
    scope: 'all',
    branch: '',
    returnBranch: '',
    remote: true,
    ascending: false,
    search: '',
    selected: sideHeads[0],
    offset: 0,
  })
  gitGraphJumpTargets.delete(root)
  gitGraphJumpRefs.delete(root)
  gitGraphFollowTargets.delete(root)
  useWorkspace.setState({
    roots: [{ id: root, name: 'Dirty history', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({
    busy: null,
    statuses: {
      [root]: {
        isRepo: true,
        branch: 'main',
        head,
        ahead: 0,
        behind: 0,
        staged: [],
        changes: [{ path: 'worktree.txt', status: ' M' }],
        untracked: [],
        conflicts: [],
        operation: null,
        pendingMessage: '',
        error: null,
      },
    },
    identities: {},
  })
  useSettings.setState({ graphDensity: 'default' })
  const read = vi.spyOn(api, 'gitGraphPage').mockResolvedValue(page)
  vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(page)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => {
    const commit = commits.find((item) => item.sha === sha) ?? commits[0]
    return { ...commit, body: '', authorTime: commit.time, labels: [], labelsTruncated: false }
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)

  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(read).toHaveResolved()))
    await act(async () => vi.waitFor(() => expect(host.textContent).toContain('side-0')))
    const futureRowLabel = [...host.querySelectorAll<HTMLElement>('span')].find(
      (span) => span.textContent === t('git.graph.working'),
    )!
    const futureNode = host.querySelector<SVGCircleElement>('circle[data-git-sha="*"]')!
    const workingPath = host.querySelector<SVGPathElement>('[data-git-graph-path="edge:*:0"]')!
    const firstSideNode = host.querySelector<SVGCircleElement>(
      `circle[data-git-sha="${sideHeads[0]}"]`,
    )!

    expect(futureRowLabel.parentElement?.nextElementSibling?.querySelector('[role="row"]')).toBe(
      host.querySelector('[role="row"][aria-selected]'),
    )
    expect(futureNode.dataset.gitLane).toBe('0')
    expect(firstSideNode.dataset.gitLane).toBe('0')
    expect(host.querySelector(`circle[data-git-sha="${head}"]`)).toBeNull()
    expect(workingPath).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    gitGraphFollowTargets.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps the selected Worktree commit located across both date orders of a paged history', async () => {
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
  const root = '/paged-history-sort-location'
  const shas = Array.from({ length: 450 }, (_, index) => String(index + 1).padStart(40, '0'))
  const commits = shas.map((sha, index) => ({
    sha,
    parents: shas[index + 1] ? [shas[index + 1]] : [],
    subject: `history-${index}`,
    author: 'Demo',
    email: 'demo@example.invalid',
    time: shas.length - index,
  }))
  const selectedCommit = commits[24]
  const orderedCommits = (ascending: boolean) => (ascending ? [...commits].reverse() : commits)
  const pageAt = (ascending: boolean, offset: number, limit: number): GitGraphPage => {
    const ordered = orderedCommits(ascending)
    const pageCommits = ordered.slice(offset, offset + limit)
    return {
      commits: pageCommits,
      refs: [],
      head: commits[0].sha,
      branch: 'main',
      snapshot: `paged-history-${ascending}`,
      offset,
      hasMore: offset + pageCommits.length < ordered.length,
      branches: ['main'],
      total: ordered.length,
    }
  }
  gitGraphNavigation.delete(root)
  gitGraphNavigation.set(root, {
    scope: 'all',
    branch: '',
    returnBranch: 'main',
    remote: false,
    remoteMode: 'none',
    tagMode: 'none',
    ascending: false,
    search: '',
    selected: selectedCommit.sha,
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Paged history', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({
    busy: null,
    statuses: {
      [root]: {
        isRepo: true,
        branch: 'main',
        head: commits[0].sha,
        ahead: 0,
        behind: 0,
        staged: [],
        changes: [{ path: 'worktree.txt', status: ' M' }],
        untracked: [],
        conflicts: [],
        operation: null,
        pendingMessage: '',
        error: null,
      },
    },
    identities: {},
  })
  useSettings.setState({ graphDensity: 'default' })
  const read = vi
    .spyOn(api, 'gitGraphPage')
    .mockImplementation(async (_root, _id, query) =>
      pageAt(query.ascending, query.offset, query.limit),
    )
  const locate = vi
    .spyOn(api, 'gitGraphLocate')
    .mockImplementation(async (_root, _id, query, sha) => {
      const ordered = orderedCommits(query.ascending)
      const index = ordered.findIndex((commit) => commit.sha === sha)
      if (index < 0) return null
      const offset = Math.floor(index / query.limit) * query.limit
      return pageAt(query.ascending, offset, query.limit)
    })
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => {
    const commit = commits.find((item) => item.sha === sha) ?? selectedCommit
    return {
      ...commit,
      body: '',
      authorTime: commit.time,
      labels: [],
      labelsTruncated: false,
    }
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} />))
    await act(async () => vi.waitFor(() => expect(read).toHaveResolved()))
    expect(host.textContent).toContain(selectedCommit.subject)
    const sortLoading = () => host.querySelector('[data-git-graph-sort-loading]')
    const graphRows = () =>
      [...host.querySelectorAll<SVGElement>('[data-git-graph-row]')].map((row) =>
        row.getAttribute('data-git-graph-row'),
      )
    const table = () => host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!
    Object.defineProperty(table(), 'scrollHeight', { configurable: true, value: 10_000 })
    const viewportCommit = commits[20]
    const viewportOffset = 7
    const selectedScreenOffset = (24 + 1) * 28 - (21 * 28 + viewportOffset)
    await act(async () => {
      table().scrollTop = 21 * 28 + viewportOffset
      table().dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    expect(viewportCommit.sha).not.toBe(selectedCommit.sha)
    const changeOrder = async (
      currentLabel: string,
      nextAscending: boolean,
      expectedScreenOffset = selectedScreenOffset,
    ) => {
      const previousReads = read.mock.calls.length
      const previousLocations = locate.mock.calls.length
      const orderButton = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${currentLabel}"]`,
      )!
      await act(async () => orderButton.click())
      await act(async () =>
        vi.waitFor(() =>
          expect(
            locate.mock.calls
              .slice(previousLocations)
              .some(
                ([, , query, sha]) =>
                  query.ascending === nextAscending &&
                  query.offset === 0 &&
                  sha === selectedCommit.sha,
              ),
          ).toBe(true),
        ),
      )
      await act(async () =>
        vi.waitFor(() => {
          expect(sortLoading()).toBeNull()
          expect(graphRows()).toContain(selectedCommit.sha)
          expect(
            host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')?.textContent,
          ).toContain(selectedCommit.subject)
        }),
      )
      const location = locate.mock.calls
        .slice(previousLocations)
        .find(([, , query]) => query.ascending === nextAscending)!
      const targetIndex = orderedCommits(nextAscending).findIndex(
        (commit) => commit.sha === selectedCommit.sha,
      )
      const pageIndex = targetIndex % location[2].limit
      const selectedTop = (pageIndex + Number(!nextAscending)) * 28
      expect(selectedTop - table().scrollTop).toBe(expectedScreenOffset)
      expect(selectedTop).toBeGreaterThanOrEqual(table().scrollTop)
      expect(selectedTop + 28).toBeLessThanOrEqual(table().scrollTop + table().clientHeight)
      expect(read).toHaveBeenCalledTimes(previousReads)
    }

    await changeOrder(t('git.graph.newest'), true)
    await act(async () => {
      table().scrollTop = 42 * 28 + viewportOffset
      table().dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    await changeOrder(t('git.graph.oldest'), false, table().clientHeight / 2)
    await changeOrder(t('git.graph.newest'), true, table().clientHeight / 2)
    await changeOrder(t('git.graph.oldest'), false, table().clientHeight / 2)
    await act(async () => {
      table().scrollTop = 15
      table().dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    const previousReads = read.mock.calls.length
    const previousLocations = locate.mock.calls.length
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.newest')}"]`)
        ?.click(),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(
          locate.mock.calls
            .slice(previousLocations)
            .some(
              ([, , query, sha]) =>
                query.ascending && query.offset === 0 && sha === selectedCommit.sha,
            ),
        ).toBe(true),
      ),
    )
    await act(async () =>
      vi.waitFor(() => {
        expect(sortLoading()).toBeNull()
        expect(graphRows()).toContain(selectedCommit.sha)
        expect(
          host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')?.textContent,
        ).toContain(selectedCommit.subject)
      }),
    )
    const selectedLocation = locate.mock.calls
      .slice(previousLocations)
      .find(([, , query, sha]) => query.ascending && sha === selectedCommit.sha)!
    const selectedIndex = orderedCommits(true).findIndex(
      (commit) => commit.sha === selectedCommit.sha,
    )
    const selectedTop = (selectedIndex % selectedLocation[2].limit) * 28
    expect(selectedTop - table().scrollTop).toBe(table().clientHeight / 2)
    expect(selectedTop).toBeGreaterThanOrEqual(table().scrollTop)
    expect(selectedTop + 28).toBeLessThanOrEqual(table().scrollTop + table().clientHeight)
    expect(read).toHaveBeenCalledTimes(previousReads)

    const workingLabel = [...host.querySelectorAll<HTMLElement>('span')].find(
      (span) => span.textContent === t('git.graph.working'),
    )!
    await act(async () => workingLabel.parentElement!.click())
    await act(async () => {
      table().scrollTop = 15
      table().dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    const starReads = read.mock.calls.length
    const starLocations = locate.mock.calls.length
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.oldest')}"]`)
        ?.click(),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(
          read.mock.calls
            .slice(starReads)
            .some(([, , query]) => !query.ascending && query.offset === 0),
        ).toBe(true),
      ),
    )
    await act(async () => vi.waitFor(() => expect(sortLoading()).toBeNull()))
    expect(locate).toHaveBeenCalledTimes(starLocations)
    expect(table().scrollTop).toBe(0)
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.newest')}"]`)
        ?.click(),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(
          read.mock.calls.some(([, , q]) => q.ascending && q.offset === commits.length - q.limit),
        ).toBe(true),
      ),
    )
    await act(async () => vi.waitFor(() => expect(sortLoading()).toBeNull()))
    expect(table().scrollTop).toBeGreaterThan(0)
    const visibleMarker = () =>
      [...host.querySelectorAll('span')].some((el) => el.textContent === t('git.graph.working'))
    expect(visibleMarker()).toBe(true)
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${t('git.graph.top')}"]`)?.click(),
    )
    await act(async () => vi.waitFor(() => expect(visibleMarker()).toBe(false)))
    expect(graphRows()).not.toContain('*')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps Worktree filters and branch location coherent after either date sort', async () => {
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
  const root = '/worktree-branch-filter-location'
  const commits = [
    {
      sha: '1'.repeat(40),
      parents: ['4'.repeat(40)],
      subject: 'feature-b tip',
      author: 'Worktree',
      email: 'worktree@example.invalid',
      time: 5000,
    },
    {
      sha: '2'.repeat(40),
      parents: ['4'.repeat(40)],
      subject: 'feature-a tip',
      author: 'Worktree',
      email: 'worktree@example.invalid',
      time: 4000,
    },
    {
      sha: '3'.repeat(40),
      parents: ['4'.repeat(40)],
      subject: 'main tip',
      author: 'Main repository',
      email: 'main@example.invalid',
      time: 3000,
    },
    {
      sha: '4'.repeat(40),
      parents: ['5'.repeat(40)],
      subject: 'shared base',
      author: 'Worktree',
      email: 'worktree@example.invalid',
      time: 2000,
    },
    {
      sha: '5'.repeat(40),
      parents: [],
      subject: 'root commit',
      author: 'Worktree',
      email: 'worktree@example.invalid',
      time: 1000,
    },
  ]
  const [featureBTip, featureATip, mainTipCommit, sharedBase] = commits
  const mainTip = mainTipCommit.sha
  const relatedRemote = { name: 'origin/feature-a', kind: 'remote' as const, sha: featureATip.sha }
  const page = (
    name: string,
    pageCommits: GitGraphPage['commits'],
    refs: GitGraphPage['refs'],
  ): GitGraphPage => ({
    commits: pageCommits,
    refs,
    head: featureBTip.sha,
    branch: 'feature-b',
    snapshot: `worktree-${name}`,
    offset: 0,
    hasMore: false,
    branches: ['feature-a', 'feature-b', 'main'],
    sources: ['origin'],
    total: pageCommits.length,
  })
  const featureA = page(
    'feature-a',
    [commits[1], commits[3], commits[4]],
    [{ name: 'feature-a', kind: 'local', sha: featureATip.sha }, relatedRemote],
  )
  const featureB = page(
    'feature-b',
    [commits[0], commits[3], commits[4]],
    [{ name: 'feature-b', kind: 'local', sha: featureBTip.sha }],
  )
  const all = page('all', commits, [
    { name: 'feature-a', kind: 'local', sha: featureATip.sha },
    { name: 'feature-b', kind: 'local', sha: featureBTip.sha },
    { name: 'main', kind: 'local', sha: mainTip },
    relatedRemote,
  ])
  gitGraphNavigation.delete(root)
  gitGraphNavigation.set(root, {
    scope: 'branch',
    branch: 'feature-a',
    returnBranch: 'feature-b',
    remote: false,
    remoteMode: 'none',
    tagMode: 'none',
    ascending: false,
    search: '',
    selected: sharedBase.sha,
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Worktree', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  const orderPage = (result: GitGraphPage, ascending: boolean) =>
    ascending ? { ...result, commits: [...result.commits].reverse() } : result
  const pageFor = (scope: string, branch: string | null | undefined) =>
    scope === 'all'
      ? all
      : scope === 'current'
        ? featureB
        : branch === 'feature-a'
          ? featureA
          : featureB
  const read = vi
    .spyOn(api, 'gitGraphPage')
    .mockImplementation(async (_root, _id, query) =>
      orderPage(pageFor(query.scope, query.branch), query.ascending),
    )
  const locate = vi
    .spyOn(api, 'gitGraphLocate')
    .mockImplementation(async (_root, _id, query, sha) => {
      const result = pageFor(query.scope, query.branch)
      return result.commits.some((commit) => commit.sha === sha)
        ? orderPage(result, query.ascending)
        : null
    })
  const branchTip = vi
    .spyOn(api, 'gitBranchTip')
    .mockImplementation(async (_root, name) =>
      name === 'feature-a' ? featureATip.sha : featureBTip.sha,
    )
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
        expect(read).toHaveBeenCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'branch', branch: 'feature-a' }),
        ),
      ),
    )
    let ascending = false
    const selectedSubject = () =>
      host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')?.textContent ?? ''
    const graphRows = () =>
      [...host.querySelectorAll<SVGElement>('[data-git-graph-row]')].map((row) =>
        row.getAttribute('data-git-graph-row'),
      )
    const sortLoading = () => host.querySelector('[data-git-graph-sort-loading]')
    const filterLoading = () => host.querySelector('[data-git-graph-filter-loading]')
    const sortTo = async (next: boolean) => {
      const previousLocations = locate.mock.calls.length
      const trigger = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t(ascending ? 'git.graph.oldest' : 'git.graph.newest')}"]`,
      )!
      await act(async () => trigger.click())
      await act(async () =>
        vi.waitFor(() =>
          expect(
            locate.mock.calls
              .slice(previousLocations)
              .some(([, , query]) => query.ascending === next),
          ).toBe(true),
        ),
      )
      const query = locate.mock.calls
        .slice(previousLocations)
        .map(([, , value]) => value)
        .find((value) => value.ascending === next)!
      await act(async () => vi.waitFor(() => expect(sortLoading()).toBeNull(), { timeout: 5000 }))
      await act(async () =>
        vi.waitFor(
          () =>
            expect(graphRows()).toEqual(
              orderPage(pageFor(query.scope, query.branch), next).commits.map(
                (commit) => commit.sha,
              ),
            ),
          { timeout: 5000 },
        ),
      )
      ascending = next
    }
    const pickBranch = async (name: string) => {
      const picker = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.graph.graph')}"]`,
      )!
      await act(async () => picker.click())
      const option = [
        ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
      ].find((button) => button.title === name)!
      await act(async () => option.click())
    }
    const pickScope = async (scope: 'current' | 'all' | 'related') => {
      const picker = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.graph.graph')}"]`,
      )!
      await act(async () => picker.click())
      const option = [
        ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
      ].find((button) => button.title === t(`git.graph.${scope}`))!
      await act(async () => option.click())
    }
    const chooseBranch = async (name: string) => {
      const graphTable =
        host.querySelector<HTMLElement>('[data-git-graph-header]')!.parentElement!.parentElement!
      graphTable.scrollTop = 900
      const previousReads = locate.mock.calls.length
      await pickBranch(name)
      const tip = name === 'feature-a' ? featureATip : featureBTip
      await act(async () =>
        vi.waitFor(() =>
          expect(
            locate.mock.calls
              .slice(previousReads)
              .some(
                ([, , query, sha]) =>
                  query.scope === 'branch' &&
                  query.branch === name &&
                  query.ascending === ascending &&
                  sha === tip.sha,
              ),
          ).toBe(true),
        ),
      )
      await act(async () =>
        vi.waitFor(
          () => {
            expect(selectedSubject()).toContain(tip.subject)
            expect(graphTable.scrollTop).toBe(
              orderPage(pageFor('branch', name), ascending).commits.findIndex(
                (commit) => commit.sha === tip.sha,
              ) * 28,
            )
            expect(graphRows()).toEqual(
              orderPage(pageFor('branch', name), ascending).commits.map((commit) => commit.sha),
            )
            expect(filterLoading()).toBeNull()
          },
          { timeout: 5000 },
        ),
      )
    }
    const jumpToMainFromFilteredBranch = async () => {
      const previousReads = locate.mock.calls.length
      await act(async () => jumpToGitCommit(root, mainTip, false, { name: 'main', kind: 'local' }))
      await vi.waitFor(() =>
        expect(
          locate.mock.calls
            .slice(previousReads)
            .some(
              ([, , query, sha]) =>
                query.scope === 'all' && query.ascending === ascending && sha === mainTip,
            ),
        ).toBe(true),
      )
      await vi.waitFor(() => expect(selectedSubject()).toContain(mainTipCommit.subject))
      expect(host.querySelector('[title="main"]')).not.toBeNull()
      expect(gitGraphJumpTargets.has(root)).toBe(false)
    }
    const chooseHeadScope = async (scope: 'current' | 'all' | 'related') => {
      const graphTable =
        host.querySelector<HTMLElement>('[data-git-graph-header]')!.parentElement!.parentElement!
      graphTable.scrollTop = 900
      const previousReads = locate.mock.calls.length
      await pickScope(scope)
      const queryScope = scope === 'related' ? 'all' : scope
      await act(async () =>
        vi.waitFor(() =>
          expect(
            locate.mock.calls
              .slice(previousReads)
              .some(
                ([, , query, sha]) =>
                  query.scope === queryScope &&
                  query.ascending === ascending &&
                  sha === featureBTip.sha,
              ),
          ).toBe(true),
        ),
      )
      if (scope === 'related')
        expect(
          locate.mock.calls.slice(previousReads).some(([, , query]) => query.relatedRemotes),
        ).toBe(true)
      await act(async () =>
        vi.waitFor(
          () => {
            expect(selectedSubject()).toContain(featureBTip.subject)
            expect(graphTable.scrollTop).toBe(
              orderPage(pageFor(queryScope, null), ascending).commits.findIndex(
                (commit) => commit.sha === featureBTip.sha,
              ) * 28,
            )
            expect(graphRows()).toEqual(
              orderPage(pageFor(queryScope, null), ascending).commits.map((commit) => commit.sha),
            )
            expect(filterLoading()).toBeNull()
          },
          { timeout: 5000 },
        ),
      )
    }
    const jumpToRenderedRelatedRemote = async () => {
      const previousReads = locate.mock.calls.length
      await act(async () =>
        jumpToGitCommit(root, featureATip.sha, false, { name: relatedRemote.name, kind: 'remote' }),
      )
      await act(async () =>
        vi.waitFor(() => expect(selectedSubject()).toContain(featureATip.subject)),
      )
      expect(locate.mock.calls.slice(previousReads)).toHaveLength(0)
      expect(host.textContent).toContain(relatedRemote.name)
      expect(useSettings.getState().gitRepositoryViews[root]?.remoteMode).toBe('local')
    }
    const locateCurrentScopeHead = async () => {
      const button = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.graph.locateCurrent')}"]`,
      )!
      await act(async () => button.click())
      await act(async () =>
        vi.waitFor(() => expect(selectedSubject()).toContain(featureBTip.subject)),
      )
      expect(gitGraphJumpTargets.has(root)).toBe(false)
    }
    const jumpToMainFromCurrentScope = async () => {
      const previousReads = locate.mock.calls.length
      await act(async () => jumpToGitCommit(root, mainTip, false, { name: 'main', kind: 'local' }))
      await vi.waitFor(() =>
        expect(
          locate.mock.calls
            .slice(previousReads)
            .some(
              ([, , query, sha]) =>
                query.scope === 'all' && query.ascending === ascending && sha === mainTip,
            ),
        ).toBe(true),
      )
      await vi.waitFor(() => expect(selectedSubject()).toContain(mainTipCommit.subject))
      expect(gitGraphJumpTargets.has(root)).toBe(false)
    }
    const filterOutSelectedTip = async () => {
      const previousReads = locate.mock.calls.length
      await pickBranch('feature-a')
      await act(async () =>
        vi.waitFor(() =>
          expect(
            locate.mock.calls
              .slice(previousReads)
              .some(([, , query, sha]) => query.branch === 'feature-a' && sha === featureATip.sha),
          ).toBe(true),
        ),
      )
      expect(branchTip).toHaveBeenLastCalledWith(root, 'feature-a', expect.any(String), 'local')
      await act(async () =>
        vi.waitFor(
          () => {
            expect(host.querySelector('[role="row"][aria-selected="true"]')).not.toBeNull()
            expect(selectedSubject()).toContain(featureATip.subject)
            expect(graphRows()).toEqual(
              orderPage(featureA, ascending).commits.map((commit) => commit.sha),
            )
            expect(filterLoading()).toBeNull()
          },
          { timeout: 5000 },
        ),
      )
    }
    const locateWorktreeHeadFromFilteredBranch = async () => {
      const previousReads = locate.mock.calls.length
      const button = host.querySelector<HTMLButtonElement>(
        `button[aria-label="${t('git.graph.locateCurrent')}"]`,
      )!
      await act(async () => button.click())
      await act(async () =>
        vi.waitFor(() =>
          expect(
            locate.mock.calls
              .slice(previousReads)
              .some(
                ([, , query, sha]) =>
                  query.scope === 'all' && query.ascending === ascending && sha === featureBTip.sha,
              ),
          ).toBe(true),
        ),
      )
      await vi.waitFor(
        async () => {
          await act(async () => {})
          expect(selectedSubject()).toContain(featureBTip.subject)
          expect(gitGraphJumpTargets.has(root)).toBe(false)
        },
        { timeout: 5000 },
      )
    }

    await sortTo(true)
    await chooseHeadScope('current')
    await locateCurrentScopeHead()
    await jumpToMainFromCurrentScope()
    await act(async () => jumpToGitCommit(root, sharedBase.sha))
    await act(async () => vi.waitFor(() => expect(selectedSubject()).toContain(sharedBase.subject)))
    await chooseBranch('feature-b')
    await chooseBranch('feature-a')
    await chooseHeadScope('all')
    await chooseHeadScope('related')
    await jumpToRenderedRelatedRemote()
    await chooseBranch('feature-a')
    await jumpToMainFromFilteredBranch()
    await filterOutSelectedTip()
    await locateWorktreeHeadFromFilteredBranch()

    await sortTo(false)
    await act(async () => jumpToGitCommit(root, sharedBase.sha))
    await act(async () => vi.waitFor(() => expect(selectedSubject()).toContain(sharedBase.subject)))
    await chooseBranch('feature-b')
    await chooseBranch('feature-a')
    await chooseHeadScope('all')
    await chooseHeadScope('related')
    await jumpToRenderedRelatedRemote()
    await chooseBranch('feature-a')
    await jumpToMainFromFilteredBranch()
    await filterOutSelectedTip()
    await locateWorktreeHeadFromFilteredBranch()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
}, 15000)

it('locates the oldest-first filtered branch tip instead of the Worktree HEAD', async () => {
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
  const root = '/oldest-first-single-branch-tip'
  const branchCommits = Array.from({ length: 40 }, (_, index) => ({
    sha: String(index + 1).padStart(40, '0'),
    parents: index < 39 ? [String(index + 2).padStart(40, '0')] : [],
    subject: index === 0 ? 'single-branch tip' : `single-branch-${index}`,
    author: 'Branch',
    email: 'branch@example.invalid',
    time: 5000 - index,
  }))
  const tip = branchCommits[0]
  const worktreeHead = {
    sha: 'f'.repeat(40),
    parents: [],
    subject: 'Worktree head',
    author: 'Worktree',
    email: 'worktree@example.invalid',
    time: 6000,
  }
  const oldestBranchCommits = [...branchCommits].reverse()
  const page = (
    name: string,
    commits: GitGraphPage['commits'],
    baseline: string,
  ): GitGraphPage => ({
    commits,
    refs: [
      { name: 'feature', kind: 'local', sha: tip.sha },
      { name: 'worktree', kind: 'local', sha: worktreeHead.sha },
    ],
    head: worktreeHead.sha,
    branch: 'worktree',
    baseline,
    snapshot: `oldest-branch-${name}`,
    offset: 0,
    hasMore: false,
    branches: ['feature', 'worktree'],
    total: commits.length,
  })
  const allPage = page('all', [...oldestBranchCommits, worktreeHead], worktreeHead.sha)
  const branchPage = page('feature', oldestBranchCommits, tip.sha)
  gitGraphNavigation.delete(root)
  gitGraphNavigation.set(root, {
    scope: 'all',
    branch: '',
    returnBranch: 'worktree',
    remote: false,
    remoteMode: 'none',
    tagMode: 'none',
    ascending: true,
    search: '',
    selected: worktreeHead.sha,
    offset: 0,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Worktree', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  useSettings.setState({ graphDensity: 'default' })
  const read = vi
    .spyOn(api, 'gitGraphPage')
    .mockImplementation(async (_root, _id, query) =>
      query.scope === 'branch' ? branchPage : allPage,
    )
  const locate = vi
    .spyOn(api, 'gitGraphLocate')
    .mockImplementation(async (_root, _id, query, sha) => {
      if (query.scope === 'all' && sha === worktreeHead.sha) return allPage
      if (query.scope === 'branch' && query.branch === 'feature' && sha === tip.sha)
        return branchPage
      return null
    })
  const branchTip = vi.spyOn(api, 'gitBranchTip').mockResolvedValue(tip.sha)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => {
    const commit = [...branchCommits, worktreeHead].find((item) => item.sha === sha) ?? tip
    return {
      ...commit,
      body: '',
      authorTime: commit.time,
      labels: [],
      labelsTruncated: false,
    }
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} />))
    await act(async () => vi.waitFor(() => expect(read).toHaveBeenCalled()))
    const picker = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.graph')}"]`,
    )!
    await act(async () => picker.click())
    const feature = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
    ].find((button) => button.title === 'feature')!
    await act(async () => feature.click())
    await act(async () =>
      vi.waitFor(() => {
        expect(locate).toHaveBeenCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ scope: 'branch', branch: 'feature', ascending: true }),
          tip.sha,
        )
        expect(
          locate.mock.calls.some(
            ([, , query, sha]) => query.scope === 'branch' && sha === worktreeHead.sha,
          ),
        ).toBe(false)
        expect(branchTip).toHaveBeenCalledWith(root, 'feature', expect.any(String), 'local')
      }),
    )
    await act(async () =>
      vi.waitFor(() => {
        const selectedRow = host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')
        expect(selectedRow?.textContent).toContain(tip.subject)
        const renderedRows = [...host.querySelectorAll<SVGElement>('[data-git-graph-row]')].map(
          (row) => row.getAttribute('data-git-graph-row'),
        )
        expect(renderedRows.at(-1)).toBe(tip.sha)
      }),
    )
    const table = host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!
    expect(table.scrollTop).toBe((oldestBranchCommits.length - 1) * 28)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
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
  const firstParent = 'd'.repeat(40)
  const initial: GitGraphPage = {
    commits: [
      {
        sha: branchTip,
        parents: [target],
        subject: 'remote UAT tip',
        author: 'Demo',
        email: 'demo@example.invalid',
        time: 1100,
      },
      {
        sha: head,
        parents: [firstParent],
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
    total: 3,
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
    layoutSeed: [
      { sha: branchTip, parents: [target] },
      { sha: head, parents: [firstParent] },
    ],
    offset: 2,
    hasMore: false,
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
  useGit.setState({
    busy: null,
    statuses: {
      [root]: {
        isRepo: true,
        branch: 'main',
        head,
        ahead: 0,
        behind: 0,
        staged: [],
        changes: [{ path: 'worktree.txt', status: ' M' }],
        untracked: [],
        conflicts: [],
        operation: null,
        pendingMessage: '',
        error: null,
      },
    },
    identities: {},
  })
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
    const workingPath = host.querySelector<SVGPathElement>('[data-git-graph-path="edge:*:0"]')
    expect(workingPath).toBeNull()
    expect(host.querySelector('circle[data-git-sha="*"]')).toBeNull()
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
    // Let act flush the initial page before asserting the rendered row.
    await act(async () => vi.waitFor(() => expect(api.gitGraphPage).toHaveResolvedWith(page)))
    expect(host.textContent).toContain('detached-0')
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

function setupCopyGraph() {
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
  const commitTime = Math.floor(Date.now() / 1000)
  const commit = {
    sha: 'a'.repeat(40),
    parents: [],
    subject: 'labeled commit',
    author: 'Author',
    email: 'author@example.invalid',
    time: commitTime,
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
    authorTime: commitTime,
    committer: commit.author,
    committerEmail: commit.email,
    labels: allLabels,
    labelsTruncated: false,
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  const mount = async () => {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(api.gitGraphPage).toHaveBeenCalled()))
    await act(async () => vi.waitFor(() => expect(host.textContent).toContain(commit.subject)))
    return [...host.querySelectorAll<HTMLElement>('[role="row"]')].find((item) =>
      item.textContent?.includes(commit.subject),
    )!
  }
  const dispose = async () => {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
  return { mount, dispose, root, host, commit, commitTime, allLabels, page }
}
it('changes the history file layout without reloading history, moving the selection or changing staging views', async () => {
  const { host, mount, dispose, root } = setupCopyGraph()
  const previous = useSettings.getState().gitRepositoryViews
  useSettings.setState({
    gitRepositoryViews: {
      [root]: { historyMode: 'tree', stagedMode: 'list', changesMode: 'group' },
    },
  })
  vi.spyOn(shellApi, 'patchPreferences').mockImplementation(async (value) =>
    normalizePreferences(value),
  )
  const files = vi.mocked(api.gitGraphFiles).mockResolvedValue({
    files: [
      { path: 'src/one.ts', status: 'M' },
      { path: 'src/two.ts', status: 'D' },
    ],
    hasMore: false,
  })
  const diff = vi.spyOn(api, 'gitGraphDiff').mockResolvedValue({
    patch: '@@ -1 +1 @@\n-old\n+new\n',
    binary: false,
    truncated: false,
  })
  try {
    await mount()
    const picker = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.graph.fileView')}"]`,
    )!
    expect(picker.dataset.tip).toBe(t('git.graph.fileTree'))
    await vi.waitFor(() =>
      expect(host.querySelector('[role=treeitem][title="src/two.ts"]')).not.toBeNull(),
    )
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[role=treeitem][title="src/two.ts"]')!.click(),
    )
    const pages = vi.mocked(api.gitGraphPage).mock.calls.length
    const reads = files.mock.calls.length
    const previews = diff.mock.calls.length
    await act(async () => picker.click())
    const group = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
      (button) => button.textContent === t('文件分组视图'),
    )!
    await act(async () => group.click())
    expect(host.querySelectorAll('.git-file-row[aria-expanded=true]')).toHaveLength(2)
    expect(host.querySelector('.git-file-row[aria-selected=true]')?.getAttribute('title')).toBe(
      'src/two.ts',
    )
    expect(api.gitGraphPage).toHaveBeenCalledTimes(pages)
    expect(files).toHaveBeenCalledTimes(reads)
    expect(diff).toHaveBeenCalledTimes(previews)
    expect(useSettings.getState().gitRepositoryViews[root]).toMatchObject({
      historyMode: 'group',
      stagedMode: 'list',
      changesMode: 'group',
    })
  } finally {
    await dispose()
    useSettings.setState({ gitRepositoryViews: previous })
  }
})
it('retries the same changed-file page, keeps earlier previews and selects a retained file after eviction', async () => {
  const { host, mount, dispose } = setupCopyGraph()
  vi.spyOn(budget, 'gitGraphPage').mockReturnValue(2)
  vi.spyOn(budget, 'gitGraphPages').mockReturnValue(1)
  const cancelled = { code: 'git.readCancelled', params: {} }
  const files = vi
    .mocked(api.gitGraphFiles)
    .mockRejectedValueOnce(cancelled)
    .mockResolvedValueOnce({
      files: [
        { path: 'first.txt', status: 'M' },
        { path: 'second.txt', status: 'M' },
      ],
      hasMore: true,
    })
    .mockRejectedValueOnce(cancelled)
    .mockResolvedValueOnce({ files: [{ path: 'third.txt', status: 'M' }], hasMore: false })
  const diff = vi.spyOn(api, 'gitGraphDiff').mockResolvedValue({
    patch: '@@ -1 +1 @@\n-old\n+new\n',
    binary: false,
    truncated: false,
  })
  const preview = () => host.querySelector('[data-file-preview-title] .git-file-name')?.textContent
  const action = (label: string) =>
    [...host.querySelectorAll('button')].find((button) => button.textContent?.trim() === label)
  try {
    await mount()
    await vi.waitFor(() => expect(action(t('common.retry'))).toBeDefined())
    await act(async () => action(t('common.retry'))!.click())
    expect(preview()).toBe('first.txt')
    await act(async () => action(t('git.graph.more'))!.click())
    expect(preview()).toBe('first.txt')
    expect(diff).toHaveBeenCalledOnce()
    await act(async () => action(t('common.retry'))!.click())
    expect(files.mock.calls.map((args) => args[4])).toEqual([0, 0, 2, 2])
    expect(preview()).toBe('second.txt')
    expect(diff).toHaveBeenCalledTimes(2)
    expect(action(t('common.retry'))).toBeUndefined()
  } finally {
    await dispose()
  }
})
it.each(['rename', 'remove', 'external removal'])(
  'reconciles locked source filters after %s without widening other filters',
  async (action) => {
    const { host, mount, dispose, page, root, commit } = setupCopyGraph()
    const previousViews = useSettings.getState().gitRepositoryViews
    const previousEpoch = useTabs.getState().diffEpoch
    const filters = {
      scope: 'branch' as const,
      branch: 'main',
      remoteSource: 'team',
      remoteMode: 'local' as const,
      tagMode: 'local' as const,
    }
    gitGraphNavigation.set(root, {
      ...filters,
      filtersLocked: true,
      returnBranch: '',
      remote: true,
      ascending: false,
      search: '',
      selected: commit.sha,
      offset: 0,
    })
    useSettings.setState({ gitRepositoryViews: { [root]: filters } })
    const patch = vi.spyOn(useSettings.getState(), 'patch').mockResolvedValue(true)
    const urls = vi.spyOn(api, 'gitRemotes')
    const query = vi.fn()
    vi.mocked(api.gitGraphPage).mockImplementation(async (_root, _id, request) => {
      query(request)
      return { ...page }
    })
    vi.mocked(api.gitGraphLocate).mockImplementation(async (_root, _id, request) => {
      query(request)
      return { ...page }
    })
    const picker = () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${t('git.settings.remoteName')}"]`)!
    page.sources = ['origin', 'team', 'team/mirror']
    try {
      await mount()
      expect(picker().disabled).toBe(true)
      expect(picker().textContent).toContain('team')
      await act(async () => notifyRemoteChange('/other', 'team', null))
      expect(picker().textContent).toContain('team')
      const name = action === 'rename' ? 'new/source' : null
      page.sources = ['origin', 'team/mirror', ...(name ? [name] : [])]
      query.mockClear()
      if (action === 'external removal') {
        await act(async () => useTabs.getState().bump(root))
        await act(async () => vi.waitFor(() => expect(query).toHaveBeenCalled()))
      } else {
        await act(async () => {
          updateGitGraphRemote(root, 'team', name)
          notifyRemoteChange(root, 'team', name)
        })
      }
      await act(async () =>
        vi.waitFor(() =>
          expect(query).toHaveBeenLastCalledWith(
            expect.objectContaining({
              scope: 'branch',
              branch: 'main',
              remoteSource: name,
              remote: true,
              relatedRemotes: true,
              remoteTags: false,
            }),
          ),
        ),
      )
      expect(picker().disabled).toBe(true)
      expect(picker().textContent).toContain(name ?? t('git.graph.allSources'))
      expect(patch).toHaveBeenCalledWith({
        gitRepositoryViews: { [root]: { ...filters, remoteSource: name ?? '' } },
      })
      expect(urls).not.toHaveBeenCalled()
    } finally {
      await dispose()
      useSettings.setState({ gitRepositoryViews: previousViews })
      useTabs.setState({ diffEpoch: previousEpoch })
    }
  },
)
it.each(['ctrlKey', 'metaKey'])(
  'compares selected history rows with %s in a separate dialog and keeps selection on close',
  async (modifier) => {
    await import('./GitComparisonDialog')
    const { host, mount, dispose, page, root, commit } = setupCopyGraph()
    const second = { ...commit, sha: 'b'.repeat(40), subject: 'previous change' }
    page.commits.push(second)
    page.total = 2
    const read = vi.spyOn(comparisonApi, 'files').mockImplementation(() => new Promise(() => {}))
    try {
      const first = await mount()
      const previous = [...host.querySelectorAll<HTMLElement>('[role="row"]')].find((row) =>
        row.textContent?.includes(second.subject),
      )!
      await act(async () => previous.click())
      await act(async () =>
        first.dispatchEvent(new MouseEvent('click', { bubbles: true, [modifier]: true })),
      )
      expect(host.querySelectorAll('[role="row"][aria-selected="true"]')).toHaveLength(2)
      expect(read).not.toHaveBeenCalled()
      await act(async () => first.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
      const options = [
        ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
      ].filter((item) =>
        [t('git.compare.selected'), t('打开版本对比')].includes(item.textContent ?? ''),
      )
      expect(options.map((button) => button.textContent)).toEqual([t('git.compare.selected')])
      const [compare] = options
      await act(async () => compare.click())
      expect(read).toHaveBeenCalledWith(
        root,
        expect.any(String),
        { from: { kind: 'commit', name: second.sha }, to: { kind: 'commit', name: commit.sha } },
        0,
        '',
        'tips',
        { skipCounts: true },
      )
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
      await act(async () =>
        dialog
          .querySelector<HTMLButtonElement>(`button[aria-label="${t('common.close')}"]`)!
          .click(),
      )
      expect(document.querySelector('[role="dialog"]')).toBeNull()
      expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[0][1])
      expect(host.querySelectorAll('[role="row"][aria-selected="true"]')).toHaveLength(2)
    } finally {
      await dispose()
    }
  },
)
async function searchControls(host: HTMLElement, code: boolean) {
  const input = host.querySelector<HTMLInputElement>('.git-history-search input')!
  const click = async (node: HTMLElement) => act(async () => node.click())
  if (code) {
    await click(host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.search.normal')}"]`)!)
    await click(
      document.querySelector<HTMLButtonElement>(
        `[data-menu-index][title="${t('git.search.code')}"]`,
      )!,
    )
    expect(document.activeElement).toBe(input)
  }
  const type = async (value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const enter = async (isComposing = false) =>
    act(async () =>
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing, bubbles: true }),
      ),
    )
  return { input, click, type, enter }
}
it.each(['normal', 'code'])(
  'locates a retained row on double-click while the first %s search is pending',
  async (mode) => {
    const { mount, dispose, host, root, commit, page } = setupCopyGraph()
    const code = mode === 'code'
    vi.spyOn(useSettings.getState(), 'patch').mockResolvedValue(true)
    let finish!: (result: GitGraphPage) => void
    const read = vi.spyOn(api, 'gitCodeSearch').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    try {
      const row = await mount()
      const { input, type, enter } = await searchControls(host, code)
      const locate = vi.mocked(api.gitGraphLocate).mockClear()
      await type('needle')
      if (code) await enter()
      expect(input.getAttribute('aria-busy')).toBe('true')
      await act(async () => row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
      expect(host.querySelector('[data-complete-checkout]')).toBeNull()
      expect(input.value).toBe('')
      expect(input.getAttribute('aria-label')).toBe(t('git.graph.search'))
      if (code) {
        expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[0][1])
        await act(async () => finish({ ...page, commits: [] }))
      }
      await act(async () =>
        vi.waitFor(() =>
          expect(locate).toHaveBeenCalledExactlyOnceWith(
            root,
            expect.any(String),
            expect.objectContaining({ search: '' }),
            commit.sha,
          ),
        ),
      )
      expect(host.querySelector('[role="row"][aria-selected="true"]')?.textContent).toContain(
        commit.subject,
      )
    } finally {
      await dispose()
    }
  },
)
it.each([false, true])(
  'uses explicit code searches with manual pages and an exact graph jump (regex %s)',
  async (regex) => {
    const { mount, dispose, host, root, commit, page } = setupCopyGraph()
    const codeCommits = Array.from({ length: 11 }, (_, i) => ({
      ...commit,
      sha: (i + 1).toString(16).padStart(40, '0'),
      subject: `matched code ${i}`,
    }))
    const read = vi.spyOn(api, 'gitCodeSearch').mockImplementation(async (_root, _id, query) => ({
      ...page,
      commits: codeCommits.slice(query.offset, query.offset + 10),
      refs: [],
      snapshot: 'code',
      hasMore: !query.offset,
      offset: query.offset,
    }))
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(360)
    try {
      await mount()
      const { input, click, type, enter } = await searchControls(host, true)
      const value = 'line.*'
      await type(value)
      if (regex)
        await click(
          host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.search.regex')}"]`)!,
        )
      await enter(true)
      expect(read).not.toHaveBeenCalled()
      if (regex)
        await click(
          host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.search.runCode')}"]`)!,
        )
      else await enter()
      expect(read).toHaveBeenCalledWith(
        root,
        expect.any(String),
        expect.objectContaining({ search: value, offset: 0, ascending: false, limit: 10 }),
        regex,
      )
      const rows = () => [...host.querySelectorAll<HTMLElement>('[role="row"][aria-selected]')]
      expect(rows()).toHaveLength(10)
      const table = rows()[0].closest<HTMLElement>('.overflow-auto')!
      await act(async () =>
        table.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 80 })),
      )
      expect(read).toHaveBeenCalledOnce()
      const more = host.querySelector<HTMLButtonElement>('[data-code-search-footer] button')!
      expect(more.textContent).toBe(t('git.search.moreCode'))
      await click(more)
      expect(read.mock.calls.at(-1)?.[2]).toMatchObject({ offset: 10, snapshot: 'code' })
      expect(rows()).toHaveLength(11)
      expect(host.querySelector('[data-code-search-footer] button')).toBeNull()
      const row = rows()[7]
      const target = codeCommits[7]
      const locate = vi.mocked(api.gitGraphLocate)
      locate.mockClear().mockResolvedValue({ ...page, commits: [target], refs: [] })
      await click(row)
      expect(input.value).toBe(value)
      expect(api.gitGraphDetail).toHaveBeenLastCalledWith(
        root,
        expect.any(String),
        target.sha,
        true,
      )
      expect(locate).not.toHaveBeenCalled()
      await act(async () => row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
      await act(async () =>
        vi.waitFor(() =>
          expect(locate).toHaveBeenCalledWith(
            root,
            expect.any(String),
            expect.objectContaining({ search: '' }),
            target.sha,
          ),
        ),
      )
      expect(input.value).toBe('')
      expect(input.getAttribute('aria-label')).toBe(t('git.graph.search'))
      expect(host.querySelector('[data-code-search-footer]')).toBeNull()
      expect(host.querySelector('[data-complete-checkout]')).toBeNull()
    } finally {
      await dispose()
    }
  },
)
it('keeps branch options, selection and viewport across code page eviction in both directions', async () => {
  const { host, mount, dispose, page, commit } = setupCopyGraph()
  const commits = Array.from({ length: 41 }, (_, index) => ({
    ...commit,
    sha: (index + 1).toString(16).padStart(40, '0'),
    subject: `match number ${index}`,
  }))
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(182)
  const read = vi.spyOn(api, 'gitCodeSearch').mockImplementation(async (_root, _id, query) => ({
    ...page,
    commits: commits.slice(query.offset, query.offset + query.limit),
    refs: [],
    branches: query.snapshot ? [] : ['main', 'topic/paging'],
    snapshot: 'code',
    hasMore: query.offset + query.limit < commits.length,
    offset: query.offset,
  }))
  try {
    await mount()
    const { click, type, enter } = await searchControls(host, true)
    await type('needle')
    await enter()
    const more = t('git.search.moreCode')
    const previous = t('git.graph.previous')
    const pageBy = (label: string) =>
      click(
        [...host.querySelectorAll<HTMLButtonElement>('[data-code-search-footer] button')].find(
          (button) => button.textContent === label,
        )!,
      )
    await pageBy(more)
    await pageBy(more)
    const table = host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!
    const top = 21 * 28 + 5
    await act(async () => {
      table.scrollTop = top
      table.dispatchEvent(new Event('scroll'))
    })
    await click(
      [...table.querySelectorAll<HTMLElement>('[role="row"]')].find((row) =>
        row.textContent?.includes(commits[24].subject),
      )!,
    )
    const scope = host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.graph.graph')}"]`)!
    for (const [action, offset] of [
      [more, 10],
      [more, 20],
      [previous, 10],
      [previous, 0],
    ] as const) {
      await pageBy(action)
      expect(table.scrollTop).toBe(top - offset * 28)
      expect(table.querySelector('[role="row"][aria-selected="true"]')?.textContent).toContain(
        commits[24].subject,
      )
      await click(scope)
      expect(document.querySelector('[data-menu-index][title="topic/paging"]')).not.toBeNull()
      await click(scope)
    }
    expect(read.mock.calls.map(([, , query]) => query.offset)).toEqual([0, 10, 20, 30, 40, 10, 0])
  } finally {
    await dispose()
  }
})
it('keeps the visible rows through submission, cancel and history refill without resubmitting', async () => {
  const { host, mount, dispose, page, commit } = setupCopyGraph()
  const pending: ((result: GitGraphPage) => void)[] = []
  const read = vi
    .spyOn(api, 'gitCodeSearch')
    .mockImplementation(() => new Promise((resolve) => pending.push(resolve)))
  const ordinary = useSettings.getState().gitRecentSearches
  try {
    await mount()
    const { input, click, type, enter } = await searchControls(host, true)
    const run = host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.search.runCode')}"]`)!
    const history = host.querySelector<HTMLButtonElement>(
      `[aria-label="${t('git.searchHistory')}"]`,
    )!
    const busy = () => input.parentElement?.querySelector('[data-git-graph-filter-spinner]')
    const row = () => host.querySelector('[role="row"][aria-selected]')?.textContent
    expect(run.nextElementSibling).toBe(history)
    expect(run.querySelector('.text-accent')).not.toBeNull()
    expect(run.disabled).toBe(true)
    await type('   ')
    await enter()
    expect(run.disabled).toBe(true)
    expect(read).not.toHaveBeenCalled()
    await type('first needle')
    const original = row()
    expect(original).toContain(commit.subject)
    run.focus()
    await click(run)
    expect(document.activeElement).toBe(input)
    expect(run.disabled).toBe(true)
    expect(busy()).not.toBeNull()
    expect(row()).toBe(original)
    await enter()
    await click(run)
    expect(read).toHaveBeenCalledOnce()
    await act(async () =>
      pending[0]({ ...page, commits: [{ ...commit, subject: 'first match' }], hasMore: true }),
    )
    expect(busy()).toBeNull()
    expect(row()).toContain('first match')
    expect(run.disabled).toBe(false)
    const result = host.querySelector('.git-graph-result-enter')
    expect(result).not.toBeNull()
    await type('second needle')
    expect(row()).toContain('first match')
    expect(host.querySelector('[data-code-search-footer] button')).toBeNull()
    await enter()
    expect(busy()).not.toBeNull()
    expect(row()).toContain('first match')
    await act(async () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    )
    expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[1][1])
    expect(busy()).toBeNull()
    await act(async () => pending[1](page))
    expect(row()).toContain('first match')
    await click(history)
    await click(
      document.querySelector<HTMLButtonElement>('[role="dialog"] button[title="first needle"]')!,
    )
    expect(input.value).toBe('first needle')
    expect(document.activeElement).toBe(input)
    expect(useSettings.getState().gitRecentSearches).toEqual(ordinary)
    expect(read).toHaveBeenCalledTimes(2)
    await click(host.querySelector<HTMLButtonElement>('[data-code-search-footer] button')!)
    expect(read.mock.calls[2][2].offset).toBe(1)
    expect(busy()).toBeNull()
    expect(host.querySelector('[data-code-search-footer] [role="status"]')).not.toBeNull()
    expect(host.querySelector('.git-graph-result-enter')).toBe(result)
    await act(async () => pending[2]({ ...page, commits: [{ ...commit, sha: 'second' }] }))
    expect(host.querySelector('.git-graph-result-enter')).toBe(result)
  } finally {
    await dispose()
  }
})
it('cancels pending code reads on request, input change and unmount, ignoring late replies', async () => {
  const { host, mount, dispose, page, commit } = setupCopyGraph()
  const cancelled: string[] = []
  vi.mocked(api.gitCancelRead).mockImplementation(async (id) => {
    cancelled.push(id)
  })
  const pending: ((result: GitGraphPage) => void)[] = []
  const read = vi
    .spyOn(api, 'gitCodeSearch')
    .mockImplementation(() => new Promise((resolve) => pending.push(resolve)))
  let lastId = ''
  try {
    await mount()
    const { click, type, enter } = await searchControls(host, true)
    await type('needle')
    await enter()
    await click(host.querySelector<HTMLButtonElement>('[data-code-search-footer] button')!)
    expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[0][1])
    await enter()
    await type('new needle')
    expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[1][1])
    await enter()
    await act(async () =>
      pending
        .slice(0, 2)
        .forEach((resolve) => resolve({ ...page, commits: [{ ...commit, subject: 'stale' }] })),
    )
    expect(host.textContent).not.toContain('stale')
    expect(read).toHaveBeenCalledTimes(3)
    lastId = read.mock.calls[2][1]
  } finally {
    await dispose()
  }
  expect(cancelled).toContain(lastId)
})
it('exports only the right-clicked full commit and cancels its own archive request', async () => {
  const { mount, dispose, root, host, page, commit } = setupCopyGraph()
  const other = { ...commit, sha: 'd'.repeat(64), subject: 'export this revision' }
  page.commits.push(other)
  page.total = 2
  const run = vi.spyOn(api, 'gitExportArchive')
  const previousNotice = currentNotice()
  try {
    const firstRow = await mount()
    const row = [...host.querySelectorAll<HTMLElement>('[role="row"]')].find((item) =>
      item.textContent?.includes(other.subject),
    )!
    const open = async () => {
      await act(async () => row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
      return [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].filter(
        (button) => button.textContent?.trim() === t('导出源码 ZIP'),
      )
    }
    const click = async () => {
      const buttons = await open()
      expect(buttons).toHaveLength(1)
      await act(async () => buttons[0].click())
    }
    run.mockResolvedValueOnce(false)
    await click()
    expect(run).toHaveBeenCalledWith(root, expect.any(String), other.sha, t('导出源码 ZIP'))
    expect(currentNotice()).toMatchObject({ kind: 'warning', message: t('已取消导出源码 ZIP') })
    expect(currentNoticeAction()).toBeUndefined()
    let finish!: (saved: boolean) => void
    run.mockReturnValueOnce(new Promise<boolean>((resolve) => (finish = resolve)))
    await click()
    const id = run.mock.calls[1][1]
    expect(host.textContent).not.toContain(t('正在导出源码 ZIP'))
    expect(host.textContent).not.toContain(t('取消导出'))
    expect(currentNotice()).toMatchObject({
      kind: 'loading',
      message: t('正在导出源码 ZIP') + ' · ' + other.sha.slice(0, 8),
    })
    const cancel = currentNoticeAction()!
    expect(cancel.label).toBe(t('取消导出'))
    await act(async () => {
      cancel.run()
      cancel.run()
    })
    expect(api.gitCancelRead).toHaveBeenCalledWith(id)
    expect(vi.mocked(api.gitCancelRead).mock.calls.filter(([key]) => key === id)).toHaveLength(1)
    expect(currentNoticeAction()?.disabled).toBe(true)
    expect(currentNotice()?.message).toContain(t('正在取消导出'))
    await act(async () => finish(false))
    expect(currentNotice()).toMatchObject({ kind: 'warning', message: t('已取消导出源码 ZIP') })
    expect(currentNoticeAction()).toBeUndefined()
    run.mockResolvedValueOnce(true)
    await click()
    expect(currentNotice()?.message).toBe(t('已导出源码 ZIP'))
    await act(async () => firstRow.click())
    await act(async () =>
      row.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })),
    )
    expect(await open()).toHaveLength(0)
    expect(run).toHaveBeenCalledTimes(3)
  } finally {
    const notice = currentNotice()
    if (notice && notice !== previousNotice) clearNotice(notice.id)
    await dispose()
  }
})
it('copies only rendered graph labels and shows every reference for the selected SHA', async () => {
  const { mount, dispose, root, host, commit, commitTime, allLabels } = setupCopyGraph()
  try {
    const row = await mount()
    expect(row.lastElementChild?.classList.contains('text-fg-emphasis-light')).toBe(true)
    expect(host.querySelector('span[title="origin"].text-fg-emphasis-light')?.textContent).toBe(
      'origin',
    )
    expect(row.querySelector('[data-git-graph-cell]')).not.toBeNull()
    const info = [
      commit.subject,
      commit.sha,
      'Author <author@example.invalid>',
      absoluteTime(commitTime),
    ].join('\n')
    await act(async () => {
      row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      row.click()
    })
    expect(document.activeElement).toBe(row)
    for (const platform of ['MacIntel', 'Win32', 'Linux x86_64']) {
      vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)
      const mac = platform === 'MacIntel'
      const copy = (target: Element, options: KeyboardEventInit = {}) =>
        target.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'c',
            bubbles: true,
            cancelable: true,
            metaKey: mac,
            ctrlKey: !mac,
            ...options,
          }),
        )
      vi.mocked(copyText).mockClear()
      expect(copy(row)).toBe(false)
      expect(copyText).toHaveBeenCalledWith(info, t('git.graph.copy'))
      expect(copy(row, { shiftKey: true })).toBe(true)
      expect(copy(row, { metaKey: !mac, ctrlKey: mac })).toBe(true)
      expect(copy(host.querySelector('input')!)).toBe(true)
      const selection = document.getSelection()!
      selection.selectAllChildren(row)
      expect(copy(row)).toBe(true)
      selection.removeAllRanges()
      expect(copyText).toHaveBeenCalledOnce()
    }
    const nativeCopy = new Event('copy', { bubbles: true, cancelable: true })
    const write = vi.fn()
    Object.defineProperty(nativeCopy, 'clipboardData', { value: { setData: write } })
    row.dispatchEvent(nativeCopy)
    expect(write).toHaveBeenCalledWith('text/plain', info)
    expect(nativeCopy.defaultPrevented).toBe(true)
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
    expect(
      [...host.querySelectorAll('[data-commit-attribution] p.text-fg-emphasis')].map(
        (date) => date.textContent,
      ),
    ).toEqual([absoluteTime(commitTime)])
    expect(host.querySelector('[data-commit-attribution]')?.textContent).not.toContain(
      t('git.graph.committer'),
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
    await dispose()
  }
})
it('starts message copy on click, honors later copies and separates Git and clipboard failures', async () => {
  const { mount, dispose, root, commit } = setupCopyGraph()
  try {
    const row = await mount()
    const actual = await vi.importActual<typeof import('../lib/clipboard')>('../lib/clipboard')
    vi.mocked(copyText).mockImplementation(actual.copyText)
    const toast = vi.spyOn(useUi.getState(), 'toast').mockImplementation(() => {})
    const failure = vi.spyOn(useUi.getState(), 'showGitFailure').mockImplementation(() => {})
    const written: string[] = []
    const write = vi
      .spyOn(clipboard, 'writeClipboard')
      .mockImplementation(async (source, current) => {
        const text = await source
        if (!current || current()) written.push(text)
      })
    const click = async (label: string) => {
      await act(async () => row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
      const button = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
        (item) => item.textContent?.trim() === label,
      )!
      const before = write.mock.calls.length
      await act(async () => {
        button.click()
        expect(write).toHaveBeenCalledTimes(before + 1)
      })
    }
    const label = t('git.graph.copyMessage')
    const message = 'subject\n\n  full body\nsecond line'
    let resolve!: (value: string) => void
    const read = vi.spyOn(api, 'gitRebaseMessage').mockResolvedValue(message)
    read.mockReturnValueOnce(new Promise<string>((done) => (resolve = done)))
    await click(label)
    expect(read).toHaveBeenCalledWith(root, expect.any(String), commit.sha)
    expect(toast).not.toHaveBeenCalled()
    await click(t('git.graph.copySha'))
    expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[0][1])
    await act(async () => resolve('stale'))
    await click(label)
    expect(written).toEqual([commit.sha, message])
    expect(toast).toHaveBeenCalledTimes(2)
    expect(toast).toHaveBeenLastCalledWith(label, 'success')
    read.mockRejectedValueOnce(new Error('missing commit'))
    await click(label)
    expect(failure).toHaveBeenCalledWith(
      expect.objectContaining({ root, operation: label, message: 'missing commit' }),
    )
    expect(toast).toHaveBeenCalledTimes(2)
    write.mockRejectedValueOnce(new Error('denied'))
    await click(label)
    expect(toast).toHaveBeenLastCalledWith('denied', 'error')
    expect(failure).toHaveBeenCalledOnce()
  } finally {
    vi.mocked(copyText).mockReset()
    await dispose()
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
    await act(async () => new Promise((resolve) => window.setTimeout(resolve, 0)))
    expect(host.textContent).toContain('resident-0')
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
    await vi.waitFor(() => expect(tags.getAttribute('aria-checked')).toBe('mixed'))
    const remote = host.querySelector<HTMLElement>(`[aria-label="${t('git.graph.remote')}"]`)!
    await act(async () => {
      remote.click()
      await vi.waitFor(() => expect(remote.getAttribute('aria-checked')).toBe('false'))
    })
    await act(async () => {
      jumpToGitCommit(root, commits[30].sha, false, { name: 'origin/feature', kind: 'remote' })
    })
    await vi.waitFor(() => expect(remote.getAttribute('aria-checked')).toBe('true'))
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
    const selectedViewportOffset = clampedTop - 30 * 28
    const expectedSelectedScrollTop = (prefix.length + 30) * 28 + selectedViewportOffset
    await act(async () => tags.click())
    await vi.waitFor(() => expect(restoredTable.scrollTop).toBe(expectedSelectedScrollTop))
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

it.each([
  { context: 'new project', ascending: false, savedAscending: undefined },
  { context: 'new worktree', ascending: false, savedAscending: undefined },
  { context: 'user-saved oldest-first view', ascending: true, savedAscending: true },
])(
  'opens a $context history at the current HEAD',
  async ({ context, ascending, savedAscending }) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(28)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
    const root = `/fresh-${context.replaceAll(' ', '-')}-history`
    const newestFirst = Array.from({ length: 6 }, (_, index) => ({
      sha: String(index + 1).padStart(40, '0'),
      parents: index < 5 ? [String(index + 2).padStart(40, '0')] : [],
      subject: index === 0 ? 'current HEAD' : `older-${index}`,
      author: 'Author',
      email: 'author@example.invalid',
      time: 1000 - index,
    }))
    const base: GitGraphPage = {
      commits: [],
      refs: [],
      head: newestFirst[0].sha,
      branch: 'main',
      baseline: newestFirst[0].sha,
      snapshot: `${ascending ? 'oldest' : 'newest'}-first-open`,
      offset: 0,
      hasMore: true,
      branches: ['main'],
      total: newestFirst.length,
    }
    const oldestPage = { ...base, commits: newestFirst.slice(3).reverse() }
    const newestPage = { ...base, commits: newestFirst.slice(0, 3) }
    const headPage = {
      ...base,
      commits: newestFirst.slice(0, 3).reverse(),
      offset: 3,
      hasMore: false,
    }
    gitGraphNavigation.delete(root)
    const previousView = useSettings.getState().gitRepositoryViews[root]
    const viewsWithRequestedOrder = { ...useSettings.getState().gitRepositoryViews }
    const repositoryView = { ...previousView }
    if (savedAscending === undefined) delete repositoryView.ascending
    else repositoryView.ascending = savedAscending
    viewsWithRequestedOrder[root] = repositoryView
    useSettings.setState({ gitRepositoryViews: viewsWithRequestedOrder })
    useWorkspace.setState({
      roots: [{ id: root, name: context, isGitRepo: true }],
      activeRootId: root,
    })
    useGit.setState({ busy: null, statuses: {}, identities: {} })
    useSettings.setState({ graphDensity: 'default' })
    const firstPage = ascending ? oldestPage : newestPage
    const loadPage = vi.spyOn(api, 'gitGraphPage').mockResolvedValue(firstPage)
    const locate = vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(headPage)
    vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => {
      const commit = newestFirst.find((item) => item.sha === sha) ?? newestFirst[0]
      return { ...commit, body: '', authorTime: commit.time, labels: [], labelsTruncated: false }
    })
    vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
    vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
    const host = document.createElement('div')
    document.body.append(host)
    const renderer = createRoot(host)
    try {
      await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
      await act(async () =>
        vi.waitFor(() =>
          expect(loadPage).toHaveBeenCalledWith(
            root,
            expect.any(String),
            expect.objectContaining({ ascending, offset: 0 }),
          ),
        ),
      )
      if (ascending) {
        expect(locate).toHaveBeenCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ ascending: true, offset: 0 }),
          newestFirst[0].sha,
        )
      } else {
        expect(locate).not.toHaveBeenCalled()
      }
      const selected = await vi.waitFor(() => {
        const row = host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')
        expect(row?.textContent).toContain('current HEAD')
        return row!
      })
      const table = selected.closest<HTMLElement>('.overflow-auto')!
      expect(table.scrollTop).toBe(ascending ? 2 * 28 : 0)
    } finally {
      await act(async () => renderer.unmount())
      host.remove()
      gitGraphNavigation.delete(root)
      if (previousView) {
        useSettings.setState({
          gitRepositoryViews: {
            ...useSettings.getState().gitRepositoryViews,
            [root]: previousView,
          },
        })
      } else {
        const views = { ...useSettings.getState().gitRepositoryViews }
        delete views[root]
        useSettings.setState({ gitRepositoryViews: views })
      }
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)

it.each([false, true])(
  'follows a moved HEAD through an excluding branch/search filter in %s-first order',
  async (ascending) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(28)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
    const root = `/filtered-head-follow-${ascending ? 'oldest' : 'newest'}`
    const previousHead = 'f'.repeat(40)
    const movingHistory = Array.from({ length: 8 }, (_, index) => ({
      sha: String(index + 1).padStart(40, '0'),
      parents: index < 7 ? [String(index + 2).padStart(40, '0')] : [],
      subject: index === 0 ? 'new current HEAD' : `history-${index}`,
      author: 'Author',
      email: 'author@example.invalid',
      time: 1000 - index,
    }))
    const nextCommits = ascending ? [...movingHistory].reverse() : movingHistory
    const target = movingHistory[0].sha
    const filteredPage: GitGraphPage = {
      commits: [
        {
          sha: previousHead,
          parents: [],
          subject: 'previous feature HEAD',
          author: 'Author',
          email: 'author@example.invalid',
          time: 2000,
        },
      ],
      refs: [{ name: 'feature', kind: 'local', sha: previousHead }],
      head: previousHead,
      branch: 'feature',
      baseline: previousHead,
      snapshot: 'filtered-before-mutation',
      offset: 0,
      hasMore: false,
      branches: ['feature'],
      total: 1,
    }
    const nextPage: GitGraphPage = {
      ...filteredPage,
      commits: nextCommits,
      refs: [{ name: 'main', kind: 'local', sha: target }],
      head: target,
      branch: 'main',
      baseline: target,
      snapshot: `filtered-after-${ascending ? 'oldest' : 'newest'}`,
      branches: ['main'],
      total: movingHistory.length,
    }
    const previousView = useSettings.getState().gitRepositoryViews[root]
    gitGraphNavigation.delete(root)
    gitGraphNavigation.set(root, {
      scope: 'branch',
      branch: 'feature',
      returnBranch: 'main',
      remote: false,
      remoteMode: 'none',
      tagMode: 'none',
      ascending,
      search: 'previous feature HEAD',
      selected: previousHead,
      offset: 0,
    })
    gitGraphJumpTargets.delete(root)
    gitGraphFollowTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    useWorkspace.setState({
      roots: [{ id: root, name: 'Filtered head', isGitRepo: true }],
      activeRootId: root,
    })
    useGit.setState({
      busy: null,
      statuses: {
        [root]: {
          isRepo: true,
          branch: 'feature',
          head: previousHead,
          ahead: 0,
          behind: 0,
          staged: [],
          changes: [],
          untracked: [],
          conflicts: [],
          operation: null,
          pendingMessage: '',
          error: null,
        },
      },
      identities: {},
    })
    useSettings.setState({ graphDensity: 'default' })
    const locate = vi
      .spyOn(api, 'gitGraphLocate')
      .mockImplementation(async (_root, _id, query, sha) =>
        sha === target && query.scope === 'all' && query.search === '' ? nextPage : null,
      )
    vi.spyOn(api, 'gitGraphPage').mockResolvedValue(filteredPage)
    vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => {
      const commit =
        movingHistory.find((item) => item.sha === sha) ??
        filteredPage.commits.find((item) => item.sha === sha)!
      return { ...commit, body: '', authorTime: commit.time, labels: [], labelsTruncated: false }
    })
    vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
    vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
    const host = document.createElement('div')
    document.body.append(host)
    const renderer = createRoot(host)
    try {
      await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
      await act(async () => vi.waitFor(() => expect(api.gitGraphPage).toHaveBeenCalled()))
      await act(async () =>
        vi.waitFor(() => expect(host.textContent).toContain('previous feature HEAD')),
      )
      const table = host
        .querySelector<HTMLElement>('[role="row"]')!
        .closest<HTMLElement>('.overflow-auto')!
      const smoothScroll = vi.fn()
      Object.defineProperty(table, 'scrollTo', { configurable: true, value: smoothScroll })

      useGit.setState((state) => ({
        statuses: {
          ...state.statuses,
          [root]: { ...state.statuses[root], branch: 'main', head: target },
        },
      }))
      await act(async () => jumpToGitCommit(root, target, true, undefined, { fresh: true }))

      await act(async () =>
        vi.waitFor(() =>
          expect(
            locate.mock.calls.some(
              ([, , query, sha]) =>
                sha === target &&
                query.scope === 'branch' &&
                query.search === 'previous feature HEAD',
            ),
          ).toBe(true),
        ),
      )
      const relaxedQuery = await vi.waitFor(() => {
        const found = locate.mock.calls.find(
          ([, , query, sha]) => sha === target && query.scope === 'all' && query.search === '',
        )
        expect(found).toBeDefined()
        return found![2]
      })
      expect(relaxedQuery.ascending).toBe(ascending)

      const selected = await vi.waitFor(() => {
        const row = host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')
        expect(row?.textContent).toContain('new current HEAD')
        return row!
      })
      const search = host.querySelector<HTMLInputElement>('input[maxlength="512"]')!
      expect(search.value).toBe('')
      expect(selected.closest<HTMLElement>('.overflow-auto')?.scrollTop).toBe(
        (ascending ? movingHistory.length - 1 : 0) * 28,
      )
      expect(smoothScroll).not.toHaveBeenCalled()
      expect(gitGraphJumpTargets.has(root)).toBe(false)
      expect(gitGraphFollowTargets.has(root)).toBe(false)
    } finally {
      await act(async () => renderer.unmount())
      host.remove()
      gitGraphNavigation.delete(root)
      gitGraphJumpTargets.delete(root)
      gitGraphFollowTargets.delete(root)
      gitGraphJumpRefs.delete(root)
      if (previousView) {
        useSettings.setState({
          gitRepositoryViews: {
            ...useSettings.getState().gitRepositoryViews,
            [root]: previousView,
          },
        })
      } else {
        const views = { ...useSettings.getState().gitRepositoryViews }
        delete views[root]
        useSettings.setState({ gitRepositoryViews: views })
      }
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)

it('locates a queued post-Pull HEAD from refreshed graph data before scrolling', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(28)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  const root = '/pull-head-location'
  const commits = Array.from({ length: 24 }, (_, index) => ({
    sha: String(index + 1).padStart(40, '0'),
    parents: index < 23 ? [String(index + 2).padStart(40, '0')] : [],
    subject: index === 12 ? 'pulled HEAD' : `commit-${index}`,
    author: 'Author',
    email: 'author@example.invalid',
    time: 1000 - index,
  }))
  const target = commits[12].sha
  const before: GitGraphPage = {
    commits,
    refs: [{ name: 'origin/main', kind: 'remote', sha: target }],
    head: commits[0].sha,
    branch: 'main',
    baseline: commits[0].sha,
    snapshot: 'before-pull',
    offset: 0,
    hasMore: false,
    branches: ['main'],
    total: commits.length,
  }
  const after: GitGraphPage = {
    ...before,
    refs: [{ name: 'main', kind: 'local', sha: target }],
    head: target,
    snapshot: 'after-pull',
  }
  gitGraphNavigation.delete(root)
  gitGraphJumpTargets.delete(root)
  gitGraphFollowTargets.delete(root)
  gitGraphJumpRefs.delete(root)
  const priorEpoch = useTabs.getState().diffEpoch[root]
  useTabs.setState({ diffEpoch: { ...useTabs.getState().diffEpoch, [root]: 0 } })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Pull location', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({
    busy: null,
    statuses: {
      [root]: {
        isRepo: true,
        branch: 'main',
        head: before.head,
        ahead: 0,
        behind: 1,
        staged: [],
        changes: [],
        untracked: [],
        conflicts: [],
        operation: null,
        pendingMessage: '',
        error: null,
      },
    },
    identities: {},
  })
  useSettings.setState({ graphDensity: 'default' })
  const pageRead = vi
    .spyOn(api, 'gitGraphPage')
    .mockResolvedValueOnce(before)
    .mockResolvedValue(after)
  const locate = vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(after)
  vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => {
    const commit = commits.find((item) => item.sha === sha) ?? commits[0]
    return { ...commit, body: '', authorTime: commit.time, labels: [], labelsTruncated: false }
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(pageRead).toHaveBeenCalledOnce()))
    const oldHeadRow = await vi.waitFor(() => {
      const row = host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')
      expect(row?.textContent).toContain('commit-0')
      return row!
    })
    const table = oldHeadRow.closest<HTMLElement>('.overflow-auto')!
    expect(table.scrollTop).toBe(0)
    const smoothScroll = vi.fn()
    Object.defineProperty(table, 'scrollTo', { configurable: true, value: smoothScroll })

    useGit.setState((state) => ({
      statuses: {
        ...state.statuses,
        [root]: { ...state.statuses[root], head: target, behind: 0 },
      },
    }))
    await act(async () => {
      queueGitGraphJump(root, target, true)
      useTabs.getState().bump(root)
    })

    await act(async () =>
      vi.waitFor(() =>
        expect(locate).toHaveBeenCalledWith(
          root,
          expect.any(String),
          expect.objectContaining({ offset: 0 }),
          target,
        ),
      ),
    )
    const selected = await vi.waitFor(() => {
      const row = host.querySelector<HTMLElement>('[role="row"][aria-selected="true"]')
      expect(row?.textContent).toContain('pulled HEAD')
      return row!
    })
    expect(selected.textContent).toContain('main')
    // The target row is placed directly below the sticky header; following
    // HEAD must not leave the viewport in a smooth-scroll transition.
    expect(selected.closest<HTMLElement>('.overflow-auto')?.scrollTop).toBe(12 * 28)
    expect(smoothScroll).not.toHaveBeenCalled()
    expect(gitGraphJumpTargets.has(root)).toBe(false)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    gitGraphJumpTargets.delete(root)
    gitGraphFollowTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    const epochs = { ...useTabs.getState().diffEpoch }
    if (priorEpoch === undefined) delete epochs[root]
    else epochs[root] = priorEpoch
    useTabs.setState({ diffEpoch: epochs })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('refreshes selected commit references across checkout, fetch and manual reload without losing the diff', async () => {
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
  const root = '/graph-reference-refresh'
  const { diffEpoch } = useTabs.getState()
  const commit = {
    sha: 'a'.repeat(40),
    parents: ['b'.repeat(40), 'c'.repeat(40)],
    subject: 'selected merge',
    author: 'Author',
    email: 'author@example.invalid',
    time: 1000,
  }
  const other = { ...commit, sha: commit.parents[0], parents: [], subject: 'other commit' }
  let page: GitGraphPage = {
    commits: [commit, other],
    refs: [{ name: 'main', kind: 'local', sha: commit.sha }],
    head: other.sha,
    branch: 'topic',
    snapshot: 'initial',
    offset: 0,
    hasMore: false,
    branches: ['main', 'topic'],
    total: 2,
  }
  const main: GitGraphLabel = { name: 'main', kind: 'local' }
  const head: GitGraphLabel = { name: 'HEAD', kind: 'head' }
  const remote: GitGraphLabel = { name: 'origin/main', kind: 'remote' }
  const detail = (labels: GitGraphLabel[]) => ({
    ...commit,
    body: 'merge body',
    authorTime: commit.time - 60,
    committer: 'Editor',
    committerEmail: 'editor@example.invalid',
    labels,
    labelsTruncated: false,
  })
  useWorkspace.setState({
    roots: [{ id: root, name: 'Refresh labels', isGitRepo: true }],
    activeRootId: root,
  })
  const identity = { name: 'Configured author', email: ' AUTHOR@EXAMPLE.INVALID ' }
  useGit.setState({
    busy: null,
    statuses: {},
    identities: { [root]: { global: identity, effective: identity, useGlobal: false } },
  })
  vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  const readPage = vi.fn(async () => page)
  vi.spyOn(api, 'gitGraphPage').mockImplementation(readPage)
  vi.spyOn(api, 'gitGraphLocate').mockImplementation(readPage)
  const reads = vi
    .spyOn(api, 'gitGraphDetail')
    .mockImplementation(async (_root, _id, sha) =>
      sha === other.sha ? { ...detail([head]), ...other } : detail([main, remote]),
    )
  const files = vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({
    files: [{ path: 'merge.txt', status: 'M' }],
    hasMore: false,
  })
  vi.spyOn(api, 'gitGraphDiff').mockResolvedValue({
    patch: 'merge diff',
    binary: false,
    truncated: false,
  })
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!
  const labels = () =>
    [...host.querySelectorAll('[data-graph-label-kind]')].map((label) => label.textContent)
  const refresh = async (update: () => void) => {
    const count = readPage.mock.calls.length
    await act(async () => update())
    await act(async () =>
      vi.waitFor(() => expect(readPage.mock.calls.length).toBeGreaterThan(count)),
    )
  }
  try {
    await act(async () => renderer.render(<GitGraphView root={root} />))
    await act(async () => vi.waitFor(() => expect(readPage).toHaveBeenCalled()))
    const row = [...host.querySelectorAll<HTMLElement>('[role="row"]')].find((item) =>
      item.textContent?.includes(commit.subject),
    )!
    await act(async () => row.click())
    expect(labels()).toEqual(['main', 'origin/main'])
    const attribution = host.querySelector('[data-commit-attribution]')!
    expect([...attribution.children].map((value) => value.textContent)).toEqual([
      `${commit.author} <${commit.email}>`,
      absoluteTime(commit.time - 60),
      `${t('git.graph.committer')}: Editor <editor@example.invalid>`,
      `${t('git.graph.commitDate')}: ${absoluteTime(commit.time)}`,
    ])
    const author = attribution.firstElementChild!
    expect(author.classList.contains('text-accent')).toBe(true)
    const parentLinks = attribution.parentElement!.previousElementSibling!
    expect(parentLinks.textContent).toBe(`${t('git.graph.parent')}:bbbbbbbbcccccccc`)
    expect(parentLinks.previousElementSibling?.textContent).toBe(commit.sha)
    await act(async () => useGit.setState({ identities: {} }))
    expect(author.classList.contains('text-accent')).toBe(false)
    await act(async () => button(t('git.graph.graph')).click())
    const accentOptions = () =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-menu-tone="accent"]')].map(
        (option) => option.title,
      )
    expect(accentOptions()).toEqual([t('git.graph.current'), 'topic'])
    await act(async () => button(t('git.graph.graph')).click())
    await act(async () => button(t('git.graph.parent')).click())
    await act(async () =>
      [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')]
        .find((item) => item.textContent?.includes('2: cccccccc'))!
        .click(),
    )
    const fileReads = files.mock.calls.length
    await act(async () => row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    page = { ...page, head: commit.sha, branch: 'main', snapshot: 'checkout' }
    reads.mockResolvedValue(detail([head, main, remote]))
    await refresh(() => host.querySelector<HTMLButtonElement>('[data-complete-checkout]')!.click())
    expect(labels()).toEqual(['HEAD', 'main', 'origin/main'])
    await act(async () => button(t('git.graph.graph')).click())
    expect(accentOptions()).toEqual([t('git.graph.current'), 'main'])
    await act(async () => button(t('git.graph.graph')).click())

    // Fetch updates a remote ref hidden in the row. The selected SHA does not change.
    page = { ...page, snapshot: 'fetch' }
    reads.mockResolvedValue(detail([head, main]))
    await refresh(() => useTabs.getState().bump(root))
    expect(labels()).toEqual(['HEAD', 'main'])
    const count = reads.mock.calls.length
    const table = host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!
    await act(async () => {
      table.scrollTop = 28
      table.dispatchEvent(new Event('scroll'))
    })
    await refresh(() => button(t('git.graph.refreshLabel')).click())
    expect(reads).toHaveBeenCalledTimes(count)

    let finish!: (value: GitGraphDetail) => void
    reads.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    page = { ...page, snapshot: 'pending' }
    await refresh(() => useTabs.getState().bump(root))
    const pendingId = reads.mock.calls.at(-1)![1]
    expect(host.querySelector('[data-copy-graph-labels]')).toBeNull()
    expect(host.textContent).toContain('merge body')
    expect(button(t('git.graph.parent')).textContent).toContain('2: cccccccc')

    page = { ...page, head: other.sha, branch: 'topic', snapshot: 'manual' }
    reads.mockResolvedValue(detail([main, { name: 'v2', kind: 'tag' }]))
    await refresh(() => button(t('git.graph.refreshLabel')).click())
    expect(cancel).toHaveBeenCalledWith(pendingId)
    expect(reads).toHaveBeenLastCalledWith(root, expect.any(String), commit.sha, true)
    await act(async () => finish(detail([head, main, remote])))
    expect(labels()).toEqual(['main', 'v2'])
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-copy-graph-labels]')!.click(),
    )
    expect(copyText).toHaveBeenLastCalledWith('main v2', t('git.graph.copyReferences'))
    expect(files).toHaveBeenCalledTimes(fileReads)
    expect(api.gitGraphDiff).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      commit.sha,
      commit.parents[1],
      'merge.txt',
      false,
      false,
    )
    await act(async () => button(t('忽略空白差异')).click())
    expect(api.gitGraphDiff).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      commit.sha,
      commit.parents[1],
      'merge.txt',
      true,
      false,
    )
    expect(files).toHaveBeenCalledTimes(fileReads)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    useTabs.setState({ diffEpoch })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('reports measured column widths and reachable keyboard bounds before and after auto reset', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const widths = [76, 666.125, 90, 180, 200]
  const observed = new Map<Element, (width: number) => void>()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private cells = new Set<Element>()
      constructor(private callback: ResizeObserverCallback) {}
      observe(cell: Element) {
        this.cells.add(cell)
        observed.set(cell, (width) => {
          const sizes = [{ inlineSize: width, blockSize: 28 }]
          this.callback(
            [
              {
                target: cell,
                borderBoxSize: sizes,
                contentBoxSize: sizes,
                devicePixelContentBoxSize: sizes,
                contentRect: new DOMRect(0, 0, width, 28),
              },
            ],
            this,
          )
        })
      }
      unobserve(cell: Element) {
        observed.delete(cell)
      }
      disconnect() {
        this.cells.forEach((cell) => this.unobserve(cell))
        this.cells.clear()
      }
    },
  )
  const bounds = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const index =
        this.getAttribute('role') === 'columnheader'
          ? [...this.parentElement!.children].indexOf(this)
          : -1
      return new DOMRect(0, 0, widths[index] ?? 0, 28)
    })
  const root = '/graph-column-widths'
  useWorkspace.setState({
    roots: [{ id: root, name: 'Graph', isGitRepo: true }],
    activeRootId: root,
  })
  const commits = ['a', 'b'].map((letter) => ({
    sha: letter.repeat(40),
    parents: letter === 'a' ? ['b'.repeat(40)] : [],
    subject: letter,
    author: 'Author',
    email: '',
    time: 1000,
  }))
  useGit.setState({ busy: null, statuses: {}, identities: {} })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(api, 'gitGraphDetail').mockResolvedValue({
    ...commits[0],
    body: '',
    authorTime: 1000,
    labels: [],
    labelsTruncated: false,
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  vi.spyOn(api, 'gitGraphPage').mockResolvedValue({
    commits,
    refs: [],
    head: commits[0].sha,
    branch: 'main',
    snapshot: 'columns',
    offset: 0,
    hasMore: false,
    branches: [],
    total: commits.length,
  })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitGraphView root={root} hideToolbar />))
    await act(async () => vi.waitFor(() => expect(api.gitGraphPage).toHaveResolved()))
    const header = host.querySelector<HTMLElement>('[data-git-graph-header]')!
    const handles = [...header.querySelectorAll('[role="separator"]')]
    const values = (attribute: string) =>
      handles.map((h) => Number(h.getAttribute('aria-value' + attribute)))
    const rowTracks = () =>
      [...host.querySelectorAll<HTMLElement>('[role="row"][aria-selected]')].map(
        (row) => row.style.gridTemplateColumns,
      )
    const checkTracks = (date?: number) => {
      const tracks = header.style.gridTemplateColumns
      const expected = date === undefined ? tracks : tracks.replace('26ch', date + 'px')
      expect(rowTracks()).toEqual([expected, expected])
    }
    expect(header.style.gridTemplateColumns).toContain('26ch')
    checkTracks(widths[4])
    expect(values('now')).toEqual(widths.slice(0, 4))
    expect(values('min')).toEqual([48, 160, 64, 100])
    expect(values('max')).toEqual([1600, 692.125, 170, 270])
    // Only the flexible Description track grew. No layout reads on the observer path.
    bounds.mockClear()
    widths[1] = 720
    await act(async () => {
      observed.get(header.children[1])!(widths[1])
      await new Promise(requestAnimationFrame)
    })
    expect(values('now')[1]).toBe(720)
    expect(values('max')[1]).toBe(746)
    // Font and scale changes can affect only Date, including fractional CSS pixels.
    widths[4] = 207.875
    await act(async () => {
      observed.get(header.children[4])!(widths[4])
      await new Promise(requestAnimationFrame)
    })
    expect(header.style.gridTemplateColumns).toContain('26ch')
    checkTracks(widths[4])
    expect(bounds).not.toHaveBeenCalled()
    await act(async () => {
      handles[1].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      )
    })
    expect(observed.has(header.children[1])).toBe(false)
    expect(values('now')).toEqual([76, 746, 64, 180])
    expect(values('max')[1]).toBe(746)
    expect(header.style.gridTemplateColumns).toContain('746px 64px')
    checkTracks()
    // No false default when the grid is still hidden on reset.
    widths[1] = 0
    await act(async () => {
      handles[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(header.style.gridTemplateColumns.replaceAll(' ', '')).toContain('minmax(260px,1fr)')
    expect(handles[1].hasAttribute('aria-valuenow')).toBe(false)
    checkTracks()
    widths[1] = 530.5
    await act(async () => {
      observed.get(header.children[1])!(widths[1])
      await new Promise(requestAnimationFrame)
    })
    expect(values('now')).toEqual(widths.slice(0, 4))
    checkTracks(widths[4])
    // Auto layout on an ultra-wide window can exceed the *manual* cap.
    await act(async () => {
      observed.get(header.children[1])!(1900)
      await new Promise(requestAnimationFrame)
    })
    expect(values('now')[1]).toBe(1900)
    expect(values('max')[1]).toBe(1900)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('shows encoding beside the preview filename and opens the clicked side at its own commit', async () => {
  const { host, mount, dispose, commit, root } = setupCopyGraph()
  const parent = 'b'.repeat(40)
  const previous = useSettings.getState().gitSyntaxHighlight
  const previousEditor = useSettings.getState().builtinTextEditor
  useSettings.setState({ gitSyntaxHighlight: true, builtinTextEditor: true })
  vi.mocked(api.gitGraphDetail).mockResolvedValue({
    ...commit,
    parents: [parent],
    authorTime: 0,
    labels: [],
    labelsTruncated: false,
    body: '',
  })
  vi.mocked(api.gitGraphFiles).mockResolvedValue({
    files: [{ path: 'src/test.ts', status: 'M' }],
    hasMore: false,
  })
  vi.spyOn(api, 'gitGraphDiff').mockResolvedValue({
    patch: '@@ -3 +6 @@\n-old text\n+shown\n',
    encoding: 'UTF-8 BOM',
    eol: 'CRLF',
    binary: false,
    truncated: false,
  })
  const changes = [commit.sha, parent].map((sha, i) => ({
    sha,
    author: 'Author',
    time: commit.time,
    subject: 'revision ' + i,
    patch: `@@ -1 +1 @@\n-before ${i}\n+after ${i}\n`,
  }))
  const history = vi
    .spyOn(api, 'gitLineHistory')
    .mockResolvedValueOnce({ commits: changes, truncated: false })
    .mockResolvedValueOnce({ commits: [], truncated: false })
  try {
    await mount()
    await vi.waitFor(() =>
      expect(host.querySelector('[data-preview-encoding]')?.textContent).toContain(
        'UTF-8 BOM · CRLF',
      ),
    )
    const control = host.querySelector('[data-preview-encoding]')!
    expect(
      control.previousElementSibling?.firstElementChild?.hasAttribute('data-file-preview-title'),
    ).toBe(true)
    expect(control.closest('footer')).toBeNull()
    expect(control.querySelector('button')?.getAttribute('aria-pressed')).toBe('false')
    expect(history).not.toHaveBeenCalled()
    await import('./LineHistoryDialog')
    for (const side of ['new', 'old']) {
      const line = side === 'new' ? 6 : 3
      await act(async () =>
        host
          .querySelector(`[data-diff-text][data-diff-side="${side}"]`)!
          .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })),
      )
      const item = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
        (el) => el.textContent === t('行历史'),
      )!
      await act(async () => item.click())
      await vi.waitFor(() =>
        expect(history).toHaveBeenLastCalledWith(
          {
            root,
            rel: 'src/test.ts',
            line,
            source: { kind: 'commit', sha: side === 'new' ? commit.sha : parent },
          },
          expect.any(String),
        ),
      )
      const dialog = host.querySelector<HTMLElement>('[role=dialog]')!
      if (side === 'new') {
        await vi.waitFor(() =>
          expect(dialog.querySelector('[data-diff-text]')?.textContent).toBe('before 0'),
        )
        const older = [...dialog.querySelectorAll('button')].find((el) =>
          el.textContent?.includes('revision 1'),
        )!
        await act(async () => older.click())
        expect(dialog.querySelector('[data-diff-text]')?.textContent).toBe('before 1')
      } else {
        await vi.waitFor(() => expect(dialog.textContent).toContain(t('此行没有已提交的历史')))
      }
      await act(async () => dialog.querySelector<HTMLButtonElement>('header button')!.click())
    }
  } finally {
    await dispose()
    useSettings.setState({ gitSyntaxHighlight: previous, builtinTextEditor: previousEditor })
  }
})
