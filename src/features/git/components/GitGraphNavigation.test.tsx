import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitGraphView } from './GitGraphView'
import { GitBlameView } from './GitBlameView'
import { api } from '../lib/ipc'
import { useWorkspace } from '../store/workspace'
import { useGit } from '../store/git'
import { useSettings } from '../store/settings'
import { forgetGitGraph, gitGraphNavigation, gitGraphJumpTargets } from '../lib/gitGraphState'
import { reclaimGitMemory } from '../lib/memory'
import { t } from '../i18n'

vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

it.each([false, true])(
  'keeps search anchors aligned and takes uncommitted blame to the visible working row (ascending=%s)',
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
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
    const root = '/navigation-' + ascending
    const shas = Array.from({ length: 64 }, (_, i) => String(i + 1).padStart(40, '0'))
    const commits = shas.map((sha, index) => ({
      sha,
      parents: shas[index + 1] ? [shas[index + 1]] : [],
      subject: 'history-' + index,
      author: 'Graph',
      email: 'graph@example.invalid',
      time: shas.length - index,
    }))
    const page = {
      commits: ascending ? [...commits].reverse() : commits,
      refs: [],
      head: shas[0],
      branch: 'main',
      snapshot: 'fixture',
      offset: 0,
      hasMore: false,
      branches: ['main'],
      total: commits.length,
    }
    const selected = page.commits[24]
    gitGraphNavigation.set(root, {
      scope: 'current',
      branch: '',
      returnBranch: 'main',
      remote: false,
      ascending,
      search: '',
      selected: selected.sha,
      offset: 0,
    })
    const path = 'worktree.txt'
    useWorkspace.setState({
      roots: [{ id: root, name: 'Navigation', isGitRepo: true }],
      activeRootId: root,
    })
    useGit.setState({
      busy: null,
      statuses: {
        [root]: {
          isRepo: true,
          branch: 'main',
          head: shas[0],
          ahead: 0,
          behind: 0,
          staged: [],
          changes: [{ path, status: ' M' }],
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
    const locate = vi.spyOn(api, 'gitGraphLocate').mockResolvedValue(page)
    vi.spyOn(api, 'gitGraphDetail').mockImplementation(async (_root, _id, sha) => ({
      ...commits.find((item) => item.sha === sha)!,
      body: '',
      authorTime: 42,
      labels: [],
      labelsTruncated: false,
    }))
    vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
    const workingDiff = vi
      .spyOn(api, 'gitDiffFull')
      .mockResolvedValue({ patch: '', truncated: false, binary: false })
    vi.spyOn(api, 'gitGraphBlame').mockResolvedValue({
      lines: ['edited'],
      truncated: false,
      ranges: [
        {
          startLine: 1,
          lineCount: 1,
          origLine: 1,
          origPath: path,
          sha: '0'.repeat(40),
          author: '',
          authorEmail: '',
          authorTime: 0,
          summary: '',
          uncommitted: true,
          previousSha: null,
          previousPath: null,
        },
      ],
    })
    const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
    const host = document.createElement('div')
    document.body.append(host)
    const renderer = createRoot(host)
    const graph = () => host.querySelector<HTMLElement>('section')!
    const table = () => host.querySelector('[role="row"]')!.closest<HTMLElement>('.overflow-auto')!
    const input = () => host.querySelector<HTMLInputElement>('input[maxlength="512"]')!
    const star = () =>
      [...graph().querySelectorAll('span')].find((el) => el.textContent === t('git.graph.working'))
        ?.parentElement
    const checkMarker = (present: boolean) => {
      expect(Boolean(star())).toBe(present)
      if (!present || !ascending)
        expect(Boolean(host.querySelector('[data-git-graph-row="*"]'))).toBe(present)
    }
    const scroll = async (top: number) =>
      act(async () => {
        table().scrollTop = top
        table().dispatchEvent(new Event('scroll', { bubbles: true }))
      })
    const search = async (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input(),
          value,
        )
        input().dispatchEvent(new Event('input', { bubbles: true }))
      })
    const view = (show: boolean) =>
      act(async () =>
        renderer.render(
          <>
            <section>{show && <GitGraphView root={root} />}</section>
            <aside>
              <GitBlameView root={root} rel={path} />
            </aside>
          </>,
        ),
      )
    const blame = () =>
      act(async () => host.querySelector<HTMLButtonElement>('aside button')!.click())
    const waitPage = async () => {
      await act(async () =>
        vi.waitFor(() =>
          expect(read.mock.calls.length + locate.mock.calls.length).toBeGreaterThan(0),
        ),
      )
      await act(async () =>
        vi.waitFor(() => expect(graph().querySelector('[role="row"]')).not.toBeNull()),
      )
    }
    const expectWorking = () => {
      checkMarker(true)
      expect(star()?.classList.contains('bg-row-selected')).toBe(true)
      expect(table().scrollTop).toBe(ascending ? commits.length * 28 : 0)
      expect(host.querySelector('[data-git-graph-row="*"]')).not.toBeNull()
      expect(input().value).toBe('')
      expect(graph().textContent).toContain(path)
      expect(gitGraphJumpTargets.has(root)).toBe(false)
    }
    try {
      await view(true)
      await waitPage()
      Object.defineProperty(table(), 'scrollHeight', { configurable: true, value: 2000 })
      checkMarker(true)
      await search('    ')
      checkMarker(true)
      await search('history')
      checkMarker(true)
      await search('')
      await act(async () => vi.waitFor(() => expect(locate).toHaveBeenCalled()))
      await scroll(21 * 28 + 7)
      const selectedRow = [...graph().querySelectorAll<HTMLElement>('[role="row"]')].find((row) =>
        row.textContent?.includes(selected.subject),
      )!
      await act(async () => selectedRow.click())
      await search('history')
      await act(async () =>
        vi.waitFor(() =>
          expect(locate).toHaveBeenLastCalledWith(
            root,
            expect.any(String),
            expect.objectContaining({ ascending, search: 'history' }),
            selected.sha,
          ),
        ),
      )
      expect(graph().querySelector('[role="row"][aria-selected="true"]')?.textContent).toContain(
        selected.subject,
      )
      expect(table().scrollTop).toBe((ascending ? 21 : 20) * 28 + 7)
      expect(star()).toBeUndefined()
      const lock = () =>
        graph().querySelector<HTMLButtonElement>(
          '[aria-label="' +
            t('git.graph.lockFilters') +
            '"],[aria-label="' +
            t('git.graph.unlockFilters') +
            '"]',
        )!
      await act(async () => lock().click())
      expect(input().disabled).toBe(true)
      await blame()
      expect(input().value).toBe('history')
      expect(gitGraphJumpTargets.has(root)).toBe(false)
      await act(async () =>
        graph()
          .querySelector('[role="row"][aria-selected="true"]')!
          .dispatchEvent(new MouseEvent('dblclick', { bubbles: true })),
      )
      expect(input().value).toBe('history')
      await act(async () => lock().click())
      expect(input().disabled).toBe(false)
      if (ascending) await view(false)
      read.mockClear()
      await blame()
      if (ascending) await view(true)
      await waitPage()
      expectWorking()
      await scroll(595)
      await blame()
      expectWorking()
      await scroll(15)
      read.mockClear()
      locate.mockClear()
      await act(async () =>
        host
          .querySelector<HTMLButtonElement>('button[aria-label="' + t('git.graph.tags') + '"]')!
          .click(),
      )
      await waitPage()
      await act(async () => vi.waitFor(() => expect(table().scrollTop).toBe(ascending ? 15 : 0)))
      const diffId = workingDiff.mock.calls.at(-1)?.[5]
      expect(diffId).toEqual(expect.any(String))
      cancel.mockClear()
      read.mockClear()
      locate.mockClear()
      await search('history')
      expect(cancel).toHaveBeenCalledWith(diffId)
      await waitPage()
      await act(async () => vi.waitFor(() => expect(star()).toBeUndefined()))
      read.mockClear()
      let finish!: (p: typeof page) => void
      if (ascending)
        read.mockResolvedValueOnce({ ...page, commits: page.commits.slice(0, 1), hasMore: true })
      read.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
      await blame()
      await act(async () => vi.waitFor(() => expect(finish).toBeTypeOf('function')))
      const clean = { ...useGit.getState().statuses[root], changes: [] }
      await act(async () => useGit.setState({ statuses: { [root]: clean } }))
      await act(async () => finish({ ...page, hasMore: true }))
      expect(gitGraphJumpTargets.has(root)).toBe(false)
      expect(graph().querySelector('[role="row"][aria-selected="true"]')).not.toBeNull()
      await blame()
      expect(gitGraphJumpTargets.has(root)).toBe(false)
      checkMarker(false)

      // During debounce the old page stays visible, but it does not belong to the
      // new query. Neither pagination nor a quick switch away/back may reuse it.
      read.mockClear()
      locate.mockClear()
      await search('history')
      const commitRow = '[role="row"][aria-selected]'
      expect(graph().querySelector(commitRow)).not.toBeNull()
      const more = [...graph().querySelectorAll('button')].find(
        (button) => button.textContent === t('git.graph.more'),
      )!
      expect(more.disabled).toBe(true)
      await act(async () => {
        table().scrollTop = table().scrollHeight
        table().dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 30 }))
      })
      expect(read).not.toHaveBeenCalled()
      await view(false)
      await view(true)
      expect(input().value).toBe('history')
      expect(graph().querySelector(commitRow)).toBeNull()
      await waitPage()
      expect(graph().querySelector(commitRow)).not.toBeNull()

      // A matching handoff is still useful, but reclaim must release it before a second switch.
      await view(false)
      await view(true)
      expect(graph().querySelector(commitRow)).not.toBeNull()
      vi.spyOn(document, 'hasFocus').mockReturnValue(false)
      await act(async () => reclaimGitMemory())
      expect(graph().querySelector(commitRow)).toBeNull()
      await view(false)

      // A late miss must not start fresh fallback reads under the cancelled request ID.
      const missing = 'f'.repeat(40)
      gitGraphJumpTargets.set(root, missing)
      let miss!: (value: null) => void
      locate.mockClear().mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            miss = resolve
          }),
      )
      read.mockClear()
      await view(true)
      expect(graph().querySelector(commitRow)).toBeNull()
      await act(async () => vi.waitFor(() => expect(locate).toHaveBeenCalledTimes(1)))
      const [, requestId, , target] = locate.mock.calls[0]
      expect(target).toBe(missing)
      await view(false)
      expect(cancel).toHaveBeenCalledWith(requestId)
      await act(async () => miss(null))
      expect(locate).toHaveBeenCalledTimes(1)
      expect(read).not.toHaveBeenCalled()
      expect(gitGraphJumpTargets.get(root)).toBe(missing)
    } finally {
      await act(async () => renderer.unmount())
      host.remove()
      forgetGitGraph(root)
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)

it.each(['locate', 'filter', 'debounce'] as const)(
  'returns to the current first page instead of a pending %s destination',
  async (mode) => {
    vi.useFakeTimers()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const root = '/graph-top-' + mode
    const [head, target] = ['a', 'b'].map((s) => ({
      sha: s.repeat(40),
      parents: [],
      subject: 'commit-' + s,
      author: 'Demo',
      email: 'demo@example.invalid',
      time: 42,
    }))
    const first = {
      commits: [head],
      refs: [],
      head: head.sha,
      branch: 'main',
      branches: ['main'],
      snapshot: 'fixture',
      offset: 0,
      hasMore: true,
      total: 1001,
    }
    const filtered = { ...first, commits: [target], hasMore: false, total: 1 }
    gitGraphNavigation.set(root, {
      scope: 'all',
      branch: '',
      returnBranch: 'main',
      remote: false,
      ascending: false,
      search: target.subject,
      selected: target.sha,
      offset: 0,
    })
    useWorkspace.setState({
      roots: [{ id: root, name: 'Test', isGitRepo: true }],
      activeRootId: root,
    })
    useGit.setState({ busy: null, statuses: {}, identities: {} })
    const read = vi
      .spyOn(api, 'gitGraphPage')
      .mockResolvedValueOnce(filtered)
      .mockResolvedValue(first)
    let resolveLocate!: (page: typeof first) => void
    const locate = vi.spyOn(api, 'gitGraphLocate').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLocate = resolve
        }),
    )
    const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
    vi.spyOn(api, 'gitGraphDetail').mockResolvedValue({
      ...target,
      body: '',
      authorTime: 42,
      labels: [],
      labelsTruncated: false,
    })
    vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
    const host = document.createElement('div')
    document.body.append(host)
    const renderer = createRoot(host)
    const row = () => host.querySelector<HTMLElement>('[role="row"][aria-selected]')!
    const top = () => host.querySelector<HTMLButtonElement>(`[aria-label="${t('git.graph.top')}"]`)!
    const advance = async (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
      })
    try {
      await act(async () => renderer.render(<GitGraphView root={root} />))
      await advance(250)
      expect(row().textContent).toContain(target.subject)
      if (mode === 'locate') {
        await act(async () => row().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
      } else {
        const input = host.querySelector<HTMLInputElement>('input[maxlength="512"]')!
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
            input,
            'commit',
          )
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
      }
      await advance(mode === 'filter' ? 250 : 1)
      expect(locate).toHaveBeenCalledTimes(mode === 'debounce' ? 0 : 1)
      expect(row().textContent).toContain(target.subject)
      await act(async () => top().click())
      await advance(300)
      if (mode !== 'debounce') {
        await act(async () =>
          resolveLocate({ ...first, offset: 1000, commits: [target], hasMore: false }),
        )
        expect(cancel).toHaveBeenCalledWith(locate.mock.calls[0][1])
      } else expect(locate).not.toHaveBeenCalled()
      expect(read).toHaveBeenLastCalledWith(
        root,
        expect.any(String),
        expect.objectContaining({ offset: 0, search: mode === 'locate' ? '' : 'commit' }),
      )
      expect(row().textContent).toContain(head.subject)
      expect(host.querySelector('[data-git-graph-filter-loading]')).toBeNull()
      await act(async () => top().click())
      expect(read).toHaveBeenCalledTimes(2)
    } finally {
      await act(async () => renderer.unmount())
      host.remove()
      forgetGitGraph(root)
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  },
)
