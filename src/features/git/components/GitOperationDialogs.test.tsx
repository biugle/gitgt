import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, type GitRepositoryRefs } from '../lib/ipc'
import defaults from '../lib/gitPreferenceDefaults.json'
import { GitPullDialog } from './GitPullDialog'
import GitFetchDialog from './GitFetchDialog'

const storeMock = vi.hoisted(() => ({
  pullSelection: vi.fn(async () => true),
  loadProjectPreferences: vi.fn(async () => {}),
}))
vi.mock('../store/git', () => ({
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
  storeMock.loadProjectPreferences.mockResolvedValue(undefined)
  vi.spyOn(api, 'gitFetch').mockResolvedValue('')
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function click(element: HTMLElement) {
  await act(async () => element.click())
}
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
    expectedUrl: '/local/remote.git',
  })
  expect(close).toHaveBeenCalledOnce()
})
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
