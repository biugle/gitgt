import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, type GitRepositoryRefs } from '../lib/ipc'
import defaults from '../lib/gitPreferenceDefaults.json'
import { notifyRemoteChange } from '../lib/remoteBranches'
import * as errors from '../lib/gitErrors'
import { t } from '../i18n'
import { GitPullDialog } from './GitPullDialog'
import GitFetchDialog from './GitFetchDialog'
import { GitRepositoryDialog } from './GitRepositoryDialog'

const storeMock = vi.hoisted(() => ({
  statuses: {} as Record<string, { head: string; branch: string }>,
  pullSelection: vi.fn(async () => true),
  pushSelection: vi.fn(async () => true),
  loadProjectPreferences: vi.fn(async () => {}),
}))
vi.mock('../store/git', () => ({
  pushSelection: storeMock.pushSelection,
  useGit: Object.assign(
    (selector: (state: { busy: null }) => unknown) => selector({ busy: null }),
    {
      getState: () => storeMock,
    },
  ),
  branchMutation: async (_root: string, _action: string, operation: () => Promise<unknown>) => {
    await operation()
    return true
  },
}))
const refs: GitRepositoryRefs = {
  head: 'a'.repeat(40),
  current: 'main',
  tagSnapshot: '',
  remotes: [{ name: 'origin', url: '/local/remote.git' }],
  refs: [
    { name: 'main', kind: 'local', sha: 'a'.repeat(40), upstream: 'origin/main' },
    { name: 'origin/main', kind: 'remote', sha: 'b'.repeat(40), upstream: '' },
  ],
}
let host: HTMLDivElement, renderer: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(api, 'gitRepositoryRefs').mockResolvedValue(refs)
  vi.spyOn(api, 'gitProjectPreferences').mockResolvedValue(defaults)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  storeMock.pullSelection.mockResolvedValue(true)
  storeMock.pushSelection.mockResolvedValue(true)
  storeMock.loadProjectPreferences.mockResolvedValue(undefined)
  vi.spyOn(api, 'gitFetch').mockResolvedValue('')
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
})
afterEach(async () => {
  storeMock.statuses = {}
  await act(async () => renderer.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function click(element: HTMLElement) {
  await act(async () => element.click())
}
const button = (label: string) =>
  host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const confirm = () => host.querySelector<HTMLButtonElement>('button.git-button-primary')!
const checkbox = (label: string) =>
  host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
const local = (branch: string) => `${t('git.repo.typeLocal')} ${branch}`
async function pick(label: string, choice: string) {
  await click(button(label))
  const items = [...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button')]
  await click(items.find((item) => item.textContent?.trim() === choice)!)
}
function repositoryWithRemotes(names: string[], selected: string): GitRepositoryRefs {
  return {
    ...refs,
    defaultFetchRemote: selected,
    defaultPushRemote: selected,
    remotes: names.map((name, index) => ({
      name,
      url: `/fetch/${name}`,
      fetchSnapshot: String(index + 1).repeat(64),
      push: { urls: [`/push/${name}`, `/backup/${name}`], snapshot: String(index + 4).repeat(64) },
    })),
    refs: [
      { ...refs.refs[0], upstream: selected ? `${selected}/release` : '' },
      ...names.flatMap((name) =>
        ['manual', name === 'team/shared' ? 'release' : 'main'].map((branch) => ({
          ...refs.refs[1],
          name: `${name}/${branch}`,
        })),
      ),
    ],
  }
}
it.each(['pull', 'fetch'])(
  'cancels abandoned %s refs and retries the options read without a transfer',
  async (mode) => {
    let finish!: (data: GitRepositoryRefs) => void
    const read = vi
      .mocked(api.gitRepositoryRefs)
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            finish = done
          }),
      )
      .mockResolvedValue(repositoryWithRemotes(['team/shared'], 'team/shared'))
    vi.mocked(api.gitProjectPreferences).mockRejectedValueOnce(new Error('unavailable'))
    const report = vi.spyOn(errors, 'reportGitError').mockImplementation(() => {})
    const close = vi.fn()
    await act(async () =>
      renderer.render(
        mode === 'pull' ? (
          <GitPullDialog root="/repo" onClose={close} />
        ) : (
          <GitFetchDialog root="/repo" onClose={close} />
        ),
      ),
    )
    expect(report).toHaveBeenCalledOnce()
    expect(api.gitCancelRead).toHaveBeenCalledExactlyOnceWith(read.mock.calls[0][1])
    const retry = mode === 'pull' ? button(t('git.refreshTip')) : confirm()
    expect(retry.disabled).toBe(false)
    expect(mode === 'pull' ? retry.title : retry.textContent).toBe(t('common.retry'))
    await click(retry)
    await act(async () => finish(refs))
    expect(read).toHaveBeenCalledTimes(2)
    expect(api.gitFetch).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
    expect(confirm().disabled).toBe(false)
    await click(confirm())
    expect(mode === 'pull' ? storeMock.pullSelection : api.gitFetch).toHaveBeenLastCalledWith(
      '/repo',
      expect.objectContaining({ remote: 'team/shared' }),
    )
    expect(close).toHaveBeenCalledOnce()
  },
)
it.each(['pull', 'push'])(
  'keeps a renamed remote when the first %s reload is cancelled and retried',
  async (mode) => {
    const label = t(mode === 'pull' ? 'git.pull.repository' : 'git.repo.pushTo')
    const read = vi
      .mocked(api.gitRepositoryRefs)
      .mockResolvedValueOnce(repositoryWithRemotes(['origin'], 'origin'))
      .mockRejectedValueOnce({ code: 'git.readCancelled' })
      .mockResolvedValue(repositoryWithRemotes(['backup', 'team/shared'], 'backup'))
    await act(async () =>
      renderer.render(
        mode === 'pull' ? (
          <GitPullDialog root="/repo" onClose={() => {}} />
        ) : (
          <GitRepositoryDialog root="/repo" mode="push" onChanged={() => {}} onClose={() => {}} />
        ),
      ),
    )
    await act(async () => notifyRemoteChange('/repo', 'origin', 'team/shared'))
    expect(confirm().disabled).toBe(true)
    expect(host.textContent).not.toContain(t('error.git.noRemote'))
    await click(button(t('git.refreshTip')))
    expect(read).toHaveBeenCalledTimes(3)
    expect(button(label).textContent).toContain('team/shared')
    expect(api.gitFetch).not.toHaveBeenCalled()
  },
)

it.each(['pull', 'push'])(
  'shows only configured remotes in %s, follows renames and requires a new choice after removal',
  async (mode) => {
    const pickerLabel = t(mode === 'pull' ? 'git.pull.repository' : 'git.repo.pushTo')
    const read = vi.mocked(api.gitRepositoryRefs)
    read.mockResolvedValue(repositoryWithRemotes([], ''))
    await act(async () =>
      renderer.render(
        mode === 'pull' ? (
          <GitPullDialog root="/repo" onClose={() => {}} />
        ) : (
          <GitRepositoryDialog root="/repo" mode="push" onChanged={() => {}} onClose={() => {}} />
        ),
      ),
    )
    expect(button(pickerLabel).disabled).toBe(true)
    if (mode === 'pull') {
      expect(host.querySelector<HTMLInputElement>('input[readonly]')?.placeholder).toBe(
        t('error.git.noRemote'),
      )
    } else {
      expect(host.textContent).toContain(t('error.git.noRemote'))
    }
    await act(async () => notifyRemoteChange('/unrelated', null, 'origin'))
    expect(read).toHaveBeenCalledTimes(1)
    read.mockResolvedValue(repositoryWithRemotes(['origin'], 'origin'))
    await act(async () => notifyRemoteChange('/repo', null, 'origin'))
    expect(read).toHaveBeenCalledTimes(2)
    expect(button(pickerLabel).textContent).toContain('origin')
    await click(button(pickerLabel))
    const items = [...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button')]
    expect(items.map((item) => item.textContent?.trim())).toEqual(['origin'])
    await click(items[0])
    read.mockResolvedValue(repositoryWithRemotes(['backup', 'team/shared'], 'backup'))
    await act(async () => {
      notifyRemoteChange('/repo', 'origin', 'team')
      notifyRemoteChange('/repo', 'team', 'team/shared')
    })
    expect(button(pickerLabel).textContent).toContain('team/shared')
    read.mockResolvedValue(repositoryWithRemotes(['backup'], 'backup'))
    await act(async () => notifyRemoteChange('/repo', 'team/shared', null))
    expect(button(pickerLabel).textContent).not.toContain('backup')
    expect(confirm().disabled).toBe(true)
    expect(confirm().dataset.tip).toBeUndefined()
    read.mockResolvedValue(repositoryWithRemotes(['backup', 'other'], 'backup'))
    await act(async () => notifyRemoteChange('/repo', null, 'other'))
    expect(button(pickerLabel).textContent).not.toContain('other')
    expect(confirm().disabled).toBe(true)
    await pick(pickerLabel, 'backup')
    expect(button(pickerLabel).textContent).toContain('backup')
    expect(api.gitFetch).not.toHaveBeenCalled()
    await act(async () => renderer.render(null))
    read.mockClear()
    await act(async () => notifyRemoteChange('/repo', 'backup', null))
    expect(read).not.toHaveBeenCalled()
  },
)
it('binds Pull refresh to the selected source, drops the old branch and excludes nested remotes', async () => {
  const data = repositoryWithRemotes(['origin', 'team', 'team/shared'], 'team/shared')
  data.defaultPushRemote = 'origin'
  vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  vi.mocked(api.gitProjectPreferences).mockResolvedValue({
    ...defaults,
    fetchPrune: true,
    fetchTags: true,
  })
  await act(async () => renderer.render(<GitPullDialog root="/repo" onClose={() => {}} />))
  const repository = t('git.pull.repository')
  const branch = t('git.pull.remoteBranch')
  expect(button(repository).textContent).toContain('team/shared')
  expect(button(branch).textContent).toContain('release')
  expect(confirm().dataset.tip).toBe(`team/shared/release → ${local('main')}`)
  await pick(branch, 'manual')
  expect(confirm().dataset.tip).toBe(`team/shared/manual → ${local('main')}`)
  await pick(repository, 'team')
  expect(confirm().dataset.tip).toBe(`team/main → ${local('main')}`)
  expect(button(branch).textContent).toContain('main')
  await click(button(branch))
  expect(document.querySelector('[data-context-menu]')?.textContent).not.toContain('shared/')
  await click(
    [...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button')].find(
      (node) => node.textContent?.trim() === 'main',
    )!,
  )
  expect(api.gitFetch).not.toHaveBeenCalled()
  await click(button(t('git.refreshTip')))
  expect(api.gitFetch).toHaveBeenCalledExactlyOnceWith('/repo', {
    allRemotes: false,
    temporary: true,
    remote: 'team',
    expectedUrl: data.remotes[1].fetchSnapshot,
    prune: true,
    storeTags: true,
  })
  await click(host.querySelector<HTMLButtonElement>('button.git-button-primary')!)
  expect(storeMock.pullSelection).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({
      remote: 'team',
      remoteBranch: 'main',
      localBranch: 'main',
      expectedUrl: data.remotes[1].fetchSnapshot,
    }),
  )
})
it.each(['local', 'remote'])(
  'requires another explicit choice if a selected %s Pull branch disappears',
  async (kind) => {
    const data = repositoryWithRemotes(['team'], 'team')
    data.refs.push({ ...refs.refs[0], name: 'topic', sha: 'd'.repeat(40) })
    const read = vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
    await act(async () => renderer.render(<GitPullDialog root="/repo" onClose={() => {}} />))
    await pick(t('git.pull.remoteBranch'), 'manual')
    await pick(t('git.pull.localBranch'), 'topic')
    expect(confirm().dataset.tip).toBe(`team/manual → ${local('topic')}`)
    read.mockResolvedValue({
      ...data,
      refs: data.refs.filter((ref) => ref.name !== (kind === 'local' ? 'topic' : 'team/manual')),
    })
    await click(button(t('git.refreshTip')))
    expect(confirm().disabled).toBe(true)
    expect(confirm().dataset.tip).toBeUndefined()
    await pick(t(kind === 'local' ? 'git.pull.localBranch' : 'git.pull.remoteBranch'), 'main')
    expect(confirm().dataset.tip).toBe(
      kind === 'local' ? `team/manual → ${local('main')}` : `team/main → ${local('topic')}`,
    )
    expect(confirm().disabled).toBe(false)
  },
)

it('uses the new HEAD for a manual retry when Pull has already switched branches', async () => {
  const data = repositoryWithRemotes(['team'], 'team')
  const tip = 'e'.repeat(40)
  data.refs.push({ ...refs.refs[0], name: 'topic', sha: tip })
  const read = vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  await act(async () => renderer.render(<GitPullDialog root="/repo" onClose={() => {}} />))
  await pick(t('git.pull.localBranch'), 'topic')
  read.mockResolvedValue({ ...data, current: 'topic', head: tip })
  storeMock.statuses['/repo'] = { head: tip, branch: 'topic' }
  storeMock.pullSelection.mockResolvedValueOnce(false)
  await click(confirm())
  expect(read).toHaveBeenCalledTimes(2)
  expect(api.gitFetch).not.toHaveBeenCalled()
  await click(confirm())
  expect(storeMock.pullSelection).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({
      expectedCurrent: 'topic',
      expectedHead: tip,
      expectedLocalHead: tip,
    }),
  )
})

it.each([true, false])(
  'refreshes only the selected Push remote and preserves a manual mapping only while it exists (present %s)',
  async (present) => {
    const data = repositoryWithRemotes(['origin', 'team', 'team/shared'], 'origin')
    const read = vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
    vi.mocked(api.gitProjectPreferences).mockResolvedValue({
      ...defaults,
      fetchAllRemotes: true,
      fetchPrune: true,
      fetchTags: false,
    })
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog root="/repo" mode="push" onClose={() => {}} onChanged={() => {}} />,
      ),
    )
    await pick(t('git.repo.pushTo'), 'team/shared')
    await pick(t('git.repo.destination', { branch: 'main' }), 'manual')
    expect(api.gitFetch).not.toHaveBeenCalled()
    expect(confirm().dataset.tip).toContain('team/shared/manual')
    read.mockResolvedValue({
      ...data,
      refs: data.refs.filter((ref) => present || ref.name !== 'team/shared/manual'),
    })
    await click(button(t('git.refreshTip')))
    expect(api.gitFetch).toHaveBeenCalledExactlyOnceWith('/repo', {
      remote: 'team/shared',
      allRemotes: false,
      temporary: true,
      prune: true,
      storeTags: false,
      expectedUrl: data.remotes[2].fetchSnapshot,
    })
    expect(confirm().disabled).toBe(!present)
    if (present) expect(confirm().dataset.tip).toContain('team/shared/manual')
    else expect(confirm().dataset.tip).toBeUndefined()
  },
)

it('keeps the explicit Track choice when refreshing an inherited same-name push', async () => {
  await act(async () =>
    renderer.render(
      <GitRepositoryDialog root="/repo" mode="push" onClose={() => {}} onChanged={() => {}} />,
    ),
  )
  const label = t('git.repo.trackBranch', { branch: 'main' })
  expect(checkbox(label).checked).toBe(true)
  await click(checkbox(label))
  await click(button(t('git.refreshTip')))
  expect(checkbox(label).checked).toBe(false)
  expect(confirm().dataset.tip).toContain('origin/main')
})

it('drops force and tag intent when Push refresh changes the tracked destination', async () => {
  const data = repositoryWithRemotes(['team'], 'team')
  const read = vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  await act(async () =>
    renderer.render(
      <GitRepositoryDialog root="/repo" mode="push" onClose={() => {}} onChanged={() => {}} />,
    ),
  )
  await click(checkbox(t('git.forcePush')))
  await click(checkbox(t('git.repo.pushTags')))
  read.mockResolvedValue({
    ...data,
    refs: [{ ...data.refs[0], upstream: 'team/manual' }, ...data.refs.slice(1)],
  })
  await click(button(t('git.refreshTip')))
  expect(confirm().dataset.tip).toContain(`${local('main')} → team/manual`)
  expect(checkbox(t('git.forcePush')).checked).toBe(false)
  expect(checkbox(t('git.repo.pushTags')).checked).toBe(false)
})

it('uses the Push default and resets force, tracking and target addresses when changing remote', async () => {
  const data = repositoryWithRemotes(['origin', 'team', 'team/shared'], 'team/shared')
  data.defaultFetchRemote = 'origin'
  vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  await act(async () =>
    renderer.render(
      <GitRepositoryDialog root="/repo" mode="push" onChanged={() => {}} onClose={() => {}} />,
    ),
  )
  const repository = t('git.repo.pushTo')
  const destination = t('git.repo.destination', { branch: 'main' })
  const force = host.querySelector<HTMLInputElement>(`input[aria-label="${t('git.forcePush')}"]`)!
  expect(button(repository).textContent).toContain('team/shared')
  expect(button(destination).textContent).toContain('release')
  expect(confirm().dataset.tip).toBe(
    `${local('main')} → team/shared/release · ${t('同步地址数量', { count: 2 })}`,
  )
  expect(host.textContent).toContain(t('推送到全部地址', { count: 2 }))
  expect(host.textContent).toContain('/backup/team/shared')
  await click(force)
  expect(force.checked).toBe(true)
  await pick(repository, 'team')
  expect(force.checked).toBe(false)
  expect(button(destination).textContent).toContain('main')
  expect(host.textContent).not.toContain('/backup/team/shared')
  expect(host.textContent).toContain('/backup/team')
  expect(confirm().dataset.tip).toContain(`${local('main')} → team/main`)
  expect(confirm().dataset.tip).not.toContain('team/shared')
  await click(host.querySelector<HTMLButtonElement>('button.git-button-primary')!)
  expect(storeMock.pushSelection).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({
      remote: 'team',
      force: false,
      expectedPush: data.remotes[1].push!.snapshot,
      branches: [expect.objectContaining({ local: 'main', remote: 'main', track: false })],
    }),
    expect.any(Function),
  )
})
it('previews the actual Pull destination, including a different local branch, without fetching', async () => {
  const data = repositoryWithRemotes(['team'], 'team')
  data.refs.push({ ...refs.refs[0], name: 'topic/2', sha: 'c'.repeat(40) })
  vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  await act(async () => renderer.render(<GitPullDialog root="/repo" onClose={() => {}} />))
  await pick(t('git.pull.remoteBranch'), 'manual')
  await pick(t('git.pull.localBranch'), 'topic/2')
  expect(confirm().dataset.tip).toBe(`team/manual → ${local('topic/2')}`)
  expect(api.gitRepositoryRefs).toHaveBeenCalledOnce()
  expect(api.gitFetch).not.toHaveBeenCalled()
  await click(confirm())
  expect(storeMock.pullSelection).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({
      localBranch: 'topic/2',
      remoteBranch: 'manual',
      expectedLocalHead: 'c'.repeat(40),
    }),
  )
})

it('counts hidden push selections and tags, rejects two sources for one destination and recovers after editing', async () => {
  const data = repositoryWithRemotes(['team'], 'team')
  data.refs.push({ ...refs.refs[0], name: 'manual', upstream: 'team/manual' })
  vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  await act(async () =>
    renderer.render(
      <GitRepositoryDialog root="/repo" mode="push" onClose={() => {}} onChanged={() => {}} />,
    ),
  )
  await click(checkbox('manual'))
  await click(checkbox(t('git.repo.pushTags')))
  const search = host.querySelector<HTMLInputElement>('input[placeholder]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'main')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(checkbox('manual')).toBeNull()
  const tip = () => confirm().dataset.tip
  expect(tip()).toContain(t('同步本地分支数量', { count: 2 }))
  expect(tip()).toContain(t('同步全部标签'))
  expect(tip()).toContain(`${local('manual')} → team/manual`)
  expect(tip()).toContain(`${local('main')} → team/release`)
  const destination = t('git.repo.destination', { branch: 'main' })
  await pick(destination, 'manual')
  expect(confirm().disabled).toBe(true)
  expect(tip()).toBe(t('推送目标重复', { target: 'team/manual' }))
  await pick(destination, 'main')
  expect(confirm().disabled).toBe(false)
  expect(tip()).toContain(`${local('main')} → team/main`)
  expect(api.gitRepositoryRefs).toHaveBeenCalledOnce()
  await click(confirm())
  expect(storeMock.pushSelection).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({
      tags: true,
      branches: [
        expect.objectContaining({ local: 'main', remote: 'main' }),
        expect.objectContaining({ local: 'manual', remote: 'manual' }),
      ],
    }),
    expect.any(Function),
  )
})

it('bounds the Push tooltip without dropping mappings from a large selection', async () => {
  const data = repositoryWithRemotes(['team/shared'], 'team/shared')
  data.refs = Array.from({ length: 120 }, (_, index) => ({
    ...refs.refs[0],
    name: `local/${index}`,
    upstream: `team/shared/review/${index}`,
  }))
  data.current = data.refs[0].name
  vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  await act(async () =>
    renderer.render(
      <GitRepositoryDialog root="/repo" mode="push" onClose={() => {}} onChanged={() => {}} />,
    ),
  )
  await click(checkbox(t('git.repo.selectAll')))
  const lines = confirm().dataset.tip!.split('\n')
  expect(lines[0]).toContain(t('同步本地分支数量', { count: 120 }))
  expect(lines.slice(1, -1)).toEqual(
    data.refs.slice(0, 5).map((ref) => `${local(ref.name)} → ${ref.upstream}`),
  )
  expect(lines.at(-1)).toBe('+ 115')
  expect(api.gitRepositoryRefs).toHaveBeenCalledOnce()
  await click(confirm())
  expect(storeMock.pushSelection).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({
      branches: data.refs.map((ref, index) =>
        expect.objectContaining({ local: ref.name, remote: `review/${index}` }),
      ),
    }),
    expect.any(Function),
  )
})

it.each([true, false])(
  'only previews a tags-only push when local tags exist (%s)',
  async (hasTags) => {
    vi.mocked(api.gitRepositoryRefs).mockResolvedValue({ ...refs, hasTags })
    await act(async () =>
      renderer.render(
        <GitRepositoryDialog root="/repo" mode="push" onClose={() => {}} onChanged={() => {}} />,
      ),
    )
    await click(checkbox('main'))
    expect(confirm().dataset.tip).toBeUndefined()
    const tags = checkbox(t('git.repo.pushTags'))
    expect(tags.disabled).toBe(!hasTags)
    await click(tags)
    expect(confirm().disabled).toBe(!hasTags)
    expect(confirm().dataset.tip).toBe(hasTags ? `${t('同步全部标签')} → origin` : undefined)
  },
)

it('blocks a selected destination that would alias a nested remote', async () => {
  const data = repositoryWithRemotes(['team', 'team/shared'], 'team')
  data.current = data.refs[0].name = 'shared/release'
  data.refs[0].upstream = 'team/shared/release'
  vi.mocked(api.gitRepositoryRefs).mockResolvedValue(data)
  await act(async () =>
    renderer.render(
      <GitRepositoryDialog root="/repo" mode="push" onClose={() => {}} onChanged={() => {}} />,
    ),
  )
  expect(confirm().disabled).toBe(true)
  expect(confirm().dataset.tip).toBe(t('error.git.remoteOverlap'))
  await pick(t('git.repo.destination', { branch: 'shared/release' }), 'main')
  expect(confirm().dataset.tip).toContain(`${local('shared/release')} → team/main`)
  expect(confirm().disabled).toBe(false)
})

it('uses the reference Pull defaults and submits the selected flags after its sole dialog', async () => {
  const close = vi.fn()
  await act(async () => renderer.render(<GitPullDialog root="/repo" onClose={close} />))
  const checkboxes = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
  expect(checkboxes.map((item) => item.checked)).toEqual([true, true, false, true])
  await click(checkboxes[3])
  await click(checkboxes[2])
  await click([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!)
  expect(storeMock.pullSelection).toHaveBeenCalledWith(
    '/repo',
    expect.objectContaining({
      expectedHead: refs.head,
      expectedLocalHead: refs.head,
      expectedUrl: '/local/remote.git',
      options: { mergeAutoCommit: true, mergeLog: true, mergeNoFf: true, pullRebase: false },
    }),
  )
  expect(close).toHaveBeenCalledOnce()
})
it('uses the reference Fetch defaults and passes all three choices without a preliminary write', async () => {
  const close = vi.fn()
  vi.mocked(api.gitRepositoryRefs).mockResolvedValue({
    ...refs,
    remotes: [{ ...refs.remotes[0], fetchSnapshot: 'fetch-snapshot' }],
  })
  await act(async () => renderer.render(<GitFetchDialog root="/repo" onClose={close} />))
  const checkboxes = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
  expect(checkboxes.map((item) => item.checked)).toEqual([true, false, false])
  expect(api.gitFetch).not.toHaveBeenCalled()
  for (const checkbox of checkboxes) await click(checkbox)
  await click([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!)
  expect(api.gitFetch).toHaveBeenCalledWith('/repo', {
    allRemotes: false,
    prune: true,
    storeTags: true,
    remote: 'origin',
    expectedUrl: 'fetch-snapshot',
  })
  expect(close).toHaveBeenCalledOnce()
})
it.each(['', 'team/shared/main'])(
  'uses the exact configured Fetch remote for upstream "%s"',
  async (upstream) => {
    vi.mocked(api.gitRepositoryRefs).mockResolvedValue({
      ...refs,
      defaultFetchRemote: 'team/shared',
      refs: [{ ...refs.refs[0], upstream }],
      remotes: ['origin', 'team', 'team/shared'].map((name) => ({ name, url: '/test/' + name })),
    })
    vi.mocked(api.gitProjectPreferences).mockResolvedValue({ ...defaults, fetchAllRemotes: false })
    await act(async () => renderer.render(<GitFetchDialog root="/repo" onClose={() => {}} />))
    await click([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!)
    expect(api.gitFetch).toHaveBeenCalledWith(
      '/repo',
      expect.objectContaining({ remote: 'team/shared', expectedUrl: '/test/team/shared' }),
    )
  },
)
it('discards a late Fetch metadata read after the repository changes', async () => {
  let finish!: (data: GitRepositoryRefs) => void
  vi.mocked(api.gitRepositoryRefs)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    .mockResolvedValueOnce({ ...refs, remotes: [{ name: 'backup', url: '/new.git' }] })
  await act(async () => renderer.render(<GitFetchDialog root="/old" onClose={() => {}} />))
  await act(async () => renderer.render(<GitFetchDialog root="/new" onClose={() => {}} />))
  await act(async () => finish(refs))
  await click([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!)
  expect(api.gitFetch).toHaveBeenCalledWith(
    '/new',
    expect.objectContaining({ remote: 'backup', expectedUrl: '/new.git' }),
  )
  expect(api.gitCancelRead).toHaveBeenCalled()
})

it.each([false, true])(
  'falls back to the configured upstream after rename only when a same-name Pull source is absent (%s)',
  async (sameName) => {
    const local = 'topic/new'
    vi.mocked(api.gitRepositoryRefs).mockResolvedValue({
      ...refs,
      current: local,
      refs: [
        { name: local, kind: 'local', sha: refs.head, upstream: 'origin/topic/old' },
        refs.refs[1],
        { name: 'origin/topic/old', kind: 'remote', sha: 'd'.repeat(40), upstream: '' },
        ...(sameName
          ? [
              {
                name: 'origin/topic/new',
                kind: 'remote' as const,
                sha: 'c'.repeat(40),
                upstream: '',
              },
            ]
          : []),
      ],
    })
    await act(async () => renderer.render(<GitPullDialog root="/repo" onClose={() => {}} />))
    const picker = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.pull.remoteBranch')}"]`,
    )!
    expect(picker.textContent).toContain(sameName ? local : 'topic/old')
    await click(picker)
    await click(
      [...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button')].find(
        (node) => node.textContent?.trim() === 'main',
      )!,
    )
    await click([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!)
    expect(storeMock.pullSelection).toHaveBeenLastCalledWith(
      '/repo',
      expect.objectContaining({ remoteBranch: 'main', localBranch: local }),
    )
  },
)

it.each([GitPullDialog, GitFetchDialog])(
  'keeps focus inside %s and leaves IME escape to the input method',
  async (Dialog) => {
    const close = vi.fn()
    await act(async () => renderer.render(<Dialog root="/repo" onClose={close} />))
    const controls = [
      ...host.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)'),
    ]
    for (const control of controls)
      Object.defineProperty(control, 'getClientRects', {
        value: () => [control.getBoundingClientRect()],
      })
    const first = controls[0],
      last = controls.at(-1)!
    first.focus()
    for (const ime of [{ isComposing: true }, { keyCode: 229 }])
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, ...ime }))
    expect(close).not.toHaveBeenCalled()
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, shiftKey: true }))
    expect(document.activeElement).toBe(last)
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(first)
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(close).toHaveBeenCalledOnce()
  },
)
