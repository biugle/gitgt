import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitGraphView } from './GitGraphView'
import { api, type GitGraphPage } from '../lib/ipc'
import { useWorkspace } from '../store/workspace'
import { useGit } from '../store/git'
import { useSettings } from '../store/settings'
import { gitGraphNavigation, jumpToGitCommit } from '../lib/gitGraphState'
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))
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
    ...commits.find((c) => c.sha === sha)!,
    body: '',
    authorTime: 1000,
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
        ).toBeGreaterThanOrEqual(2),
      ),
    )
    expect(table.scrollTop).toBeGreaterThan(0)
    expect(host.textContent).not.toContain('Current filters exclude')
    const input = host.querySelector<HTMLInputElement>('input[maxlength="512"]')!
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
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    gitGraphNavigation.delete(root)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
