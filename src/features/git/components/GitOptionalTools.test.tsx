import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import GitLfsDialog from './GitLfsDialog'
import GitFlowDialog from './GitFlowDialog'
import GitFileHistoryDialog from './GitFileHistoryDialog'
import { api } from '../lib/ipc'
import { useUi } from '../store/ui'
import { t } from '../i18n'

vi.mock('../store/git', () => ({
  useGit: (select: (state: { busy: null; identities: object }) => unknown) =>
    select({ busy: null, identities: {} }),
  branchMutation: vi.fn(async (_root: string, _action: string, run: () => Promise<void>) => {
    await run()
    return true
  }),
}))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function mount(view: React.ReactNode) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(view))
  return {
    host,
    close: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}
it('does not initialize LFS automatically and refuses unavailable operations', async () => {
  vi.spyOn(api, 'gitLfsInfo').mockResolvedValue({
    available: false,
    version: '',
    patterns: [],
    truncated: false,
  })
  vi.spyOn(api, 'gitRemotes').mockResolvedValue([])
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const action = vi.spyOn(api, 'gitLfsAction').mockResolvedValue(undefined)
  const view = await mount(<GitLfsDialog root="/fixture" onClose={() => {}} />)
  try {
    expect(view.host.textContent).toContain(t('LFS 未安装'))
    expect(action).not.toHaveBeenCalled()
  } finally {
    await view.close()
  }
})
it('initializes LFS only after a repository-scoped confirmation', async () => {
  vi.spyOn(api, 'gitLfsInfo').mockResolvedValue({
    available: true,
    version: 'git-lfs/test',
    patterns: [],
    truncated: false,
  })
  vi.spyOn(api, 'gitRemotes').mockResolvedValue([])
  const action = vi.spyOn(api, 'gitLfsAction').mockResolvedValue(undefined)
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(false)
  const view = await mount(<GitLfsDialog root="/fixture" onClose={() => {}} />)
  try {
    const button = [...view.host.querySelectorAll('button')].find(
      (node) => node.textContent === t('初始化 Git LFS'),
    )!
    await act(async () => button.click())
    expect(action).not.toHaveBeenCalled()
    confirm.mockResolvedValue(true)
    await act(async () => button.click())
    expect(action).toHaveBeenCalledWith('/fixture', 'initialize', null, null, null)
    expect(confirm).toHaveBeenCalledTimes(2)
  } finally {
    await view.close()
  }
})
it('keeps a pending Git-flow plan locked to its saved branch and configuration', async () => {
  const config = {
    production: 'main',
    development: 'develop',
    feature: 'feature/',
    release: 'release/',
    hotfix: 'hotfix/',
  }
  const pending = {
    branch: 'feature/test',
    sha: 'a'.repeat(40),
    kind: 'feature' as const,
    config,
    tag: null,
    deleteBranch: true,
  }
  vi.spyOn(api, 'gitFlowInfo').mockResolvedValue({
    configured: true,
    config,
    branches: ['main', 'develop', 'feature/test'],
    current: 'develop',
    pending,
  })
  const finish = vi.spyOn(api, 'gitFlowFinish').mockResolvedValue(undefined)
  vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
  const view = await mount(<GitFlowDialog root="/fixture" onClose={() => {}} />)
  try {
    const button = [...view.host.querySelectorAll('button')].find(
      (node) => node.textContent === t('继续 Git-flow'),
    )!
    await act(async () => button.click())
    expect(finish).toHaveBeenCalledWith('/fixture', 'feature/test', 'feature', null, true)
  } finally {
    await view.close()
  }
})
it('disables automatic capitalization for Git-flow branch names and prefixes', async () => {
  const config = {
    production: 'main',
    development: 'develop',
    feature: 'feature/',
    release: 'release/',
    hotfix: 'hotfix/',
  }
  vi.spyOn(api, 'gitFlowInfo').mockResolvedValue({
    configured: false,
    config,
    branches: ['main', 'develop'],
    current: 'main',
    pending: null,
  })
  const view = await mount(<GitFlowDialog root="/fixture" onClose={() => {}} />)
  try {
    const fields = [
      view.host.querySelector<HTMLInputElement>(`input[aria-label="${t('开发分支')}"]`),
      ...(['feature', 'release', 'hotfix'] as const).map((name) =>
        view.host.querySelector<HTMLInputElement>(
          `input[aria-label="${t(`Git-flow ${name} 前缀`)}"]`,
        ),
      ),
    ]
    expect(fields).toHaveLength(4)
    for (const field of fields) {
      expect(field).not.toBeNull()
      expect(field?.getAttribute('autocapitalize')).toBe('none')
      expect(field?.getAttribute('autocorrect')).toBe('off')
    }
  } finally {
    await view.close()
  }
})
it('previews an old file revision at its historical name and cancels reads on close', async () => {
  await import('./GitImagePreview')
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const entry = {
    sha: 'b'.repeat(40),
    parents: ['a'.repeat(40)],
    subject: 'Before rename',
    author: 'Demo',
    email: 'demo@example.invalid',
    time: 1,
    path: 'old.txt',
    previousPath: null,
    status: 'M',
  }
  const image = {
    ...entry,
    subject: 'Original image',
    sha: entry.parents[0],
    parents: [],
    path: 'icon.JPEG',
  }
  const compare = vi
    .spyOn(api, 'gitImageComparison')
    .mockImplementation(() => new Promise(() => {}))
  const history = vi
    .spyOn(api, 'gitFileHistory')
    .mockResolvedValue({ entries: [entry, image], anchor: entry.sha, hasMore: false })
  const diff = vi
    .spyOn(api, 'gitGraphDiff')
    .mockResolvedValue({ patch: '', binary: false, truncated: false })
  const detail = vi.spyOn(api, 'gitGraphDetail').mockResolvedValue({
    ...entry,
    time: 2,
    authorTime: 1,
    committer: entry.author,
    committerEmail: entry.email,
    body: '',
    labels: [],
    labelsTruncated: false,
  })
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const view = await mount(
    <GitFileHistoryDialog root="/fixture" rel="new.txt" revision={null} onClose={() => {}} />,
  )
  try {
    expect(history).toHaveBeenCalledWith('/fixture', 'new.txt', null, 0, expect.any(String))
    expect(diff).toHaveBeenCalledWith(
      '/fixture',
      expect.any(String),
      entry.sha,
      entry.parents[0],
      'old.txt',
      false,
      false,
    )
    expect(detail).toHaveBeenCalledWith(
      '/fixture',
      expect.stringMatching(/^file-history-detail:/),
      entry.sha,
    )
    expect(view.host.textContent).toContain(t('git.graph.commitDate'))
    expect(view.host.textContent).not.toContain(t('git.graph.committer'))
    await act(async () =>
      view.host.querySelector<HTMLElement>(`[title="${image.subject}"]`)!.click(),
    )
    await vi.waitFor(() => expect(compare).toHaveBeenCalledOnce())
    expect(compare.mock.calls[0].slice(2, 6)).toEqual([image.path, image.sha, null, null])
    expect(detail).toHaveBeenCalledWith('/fixture', expect.any(String), image.sha)
    expect(diff).toHaveBeenCalledOnce()
    const toggle = () =>
      view.host.querySelector<HTMLButtonElement>(`[aria-label="${t('忽略空白差异')}"]`)
    expect(toggle()).toBeNull()
    diff.mockRejectedValueOnce({ code: 'git.readCancelled' })
    await act(async () =>
      view.host.querySelector<HTMLElement>(`[title="${entry.subject}"]`)!.click(),
    )
    expect(view.host.textContent).not.toContain(t('diff.loading'))
    const retry = [...view.host.querySelectorAll('button')].find(
      (button) => button.textContent === t('common.retry'),
    )!
    await act(async () => retry.click())
    expect(diff).toHaveBeenCalledTimes(3)
    expect(diff.mock.calls[2].slice(2)).toEqual([
      entry.sha,
      entry.parents[0],
      entry.path,
      false,
      false,
    ])
    await act(async () => toggle()!.click())
    expect(diff.mock.calls[3].slice(2)).toEqual([
      entry.sha,
      entry.parents[0],
      entry.path,
      true,
      false,
    ])
    expect(view.host.textContent).not.toContain(t('common.retry'))
    expect(history).toHaveBeenCalledOnce()
    expect(cancel).toHaveBeenCalledWith(compare.mock.calls[0][1])
    await act(async () =>
      view.host.querySelector<HTMLElement>(`[title="${image.subject}"]`)!.click(),
    )
    expect(compare).toHaveBeenCalledTimes(2)
  } finally {
    await view.close()
  }
  expect(cancel).toHaveBeenCalledWith(expect.stringMatching(/^file-diff:/))
  expect(cancel).toHaveBeenCalledWith(expect.stringMatching(/^file-history-detail:/))
  expect(cancel).toHaveBeenCalledWith(compare.mock.calls[1][1])
})
