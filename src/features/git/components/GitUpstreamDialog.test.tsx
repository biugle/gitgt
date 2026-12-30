import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { api, type GitBranch, type GitUpstreamPreview } from '../lib/ipc'
import { useGit } from '../store/git'
import { useWorkspace } from '../store/workspace'
import { useTabs } from '../store/tabs'
import { useUi } from '../store/ui'
import GitUpstreamDialog from './GitUpstreamDialog'

const root = '/repo'
const branch: GitBranch = {
  name: 'topic',
  kind: 'local',
  current: false,
  sha: 'abcdef0',
  upstream: '',
  time: 0,
  subject: '',
}
const close = vi.fn()
const changed = vi.fn()
let host: HTMLDivElement, renderer: Root
let git: ReturnType<typeof useGit.getState>
let workspace: ReturnType<typeof useWorkspace.getState>
let tabs: ReturnType<typeof useTabs.getState>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  git = useGit.getState()
  workspace = useWorkspace.getState()
  tabs = useTabs.getState()
  useWorkspace.setState({
    roots: [{ id: root, name: 'Repo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({
    busy: null,
    invalidateBranches: vi.fn(),
    loadBranches: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
  })
  useTabs.setState({ diffEpoch: { [root]: 0 }, bump: vi.fn() })
  vi.spyOn(api, 'gitSetUpstream').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  close.mockClear()
  changed.mockClear()
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useGit.setState(git, true)
  useWorkspace.setState(workspace, true)
  useTabs.setState(tabs, true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function render(data: GitUpstreamPreview) {
  vi.spyOn(api, 'gitUpstreamPreview').mockResolvedValue(data)
  await act(async () =>
    renderer.render(
      <GitUpstreamDialog root={root} branch={branch} onClose={close} onChanged={changed} />,
    ),
  )
  expect(api.gitUpstreamPreview).toHaveBeenCalledWith(
    root,
    branch.name,
    branch.sha,
    expect.any(String),
  )
}
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!
const picker = (label: string) =>
  host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
async function pick(label: string, choice: string) {
  await act(async () => picker(label)!.click())
  const option = [
    ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] button'),
  ].find((item) => item.textContent?.trim() === choice)
  expect(option).toBeDefined()
  await act(async () => option!.click())
}

it('offers only the branch picker for one source and refreshes status, refs and graph after setting', async () => {
  await render({ current: null, choices: { backup: ['main', 'release/v1'] }, snapshot: 'plan' })
  expect(picker(t('git.settings.remotes'))).toBeNull()
  expect(button(t('解除跟踪'))).toBeUndefined()
  expect(button(t('common.save')).disabled).toBe(true)
  await pick(t('git.repo.remoteBranch'), 'release/v1')
  await act(async () => button(t('common.save')).click())
  expect(api.gitSetUpstream).toHaveBeenCalledWith(root, 'topic', 'plan', {
    remote: 'backup',
    branch: 'release/v1',
  })
  expect(useGit.getState().loadBranches).toHaveBeenCalledWith(root, true)
  expect(useGit.getState().refresh).toHaveBeenCalledWith(root, true, false)
  expect(useTabs.getState().bump).toHaveBeenCalledWith(root)
  expect(changed).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})

it('keeps the current upstream visible while switching to a nested remote with the same branch name', async () => {
  await render({
    current: { remote: 'team', branch: 'main' },
    choices: { team: ['main'], 'team/fork': ['main', 'other'] },
    snapshot: 'original',
  })
  expect(button(t('common.save')).disabled).toBe(true)
  await pick(t('git.settings.remotes'), 'team/fork')
  expect(host.textContent).toContain('team/main')
  await pick(t('git.repo.remoteBranch'), 'main')
  await act(async () => button(t('common.save')).click())
  expect(api.gitSetUpstream).toHaveBeenCalledWith(root, 'topic', 'original', {
    remote: 'team/fork',
    branch: 'main',
  })
})

it('lets the user explicitly stop tracking a missing upstream, after confirmation only', async () => {
  await render({ current: { remote: 'team', branch: 'deleted' }, choices: {}, snapshot: 'gone' })
  const confirm = vi
    .spyOn(useUi.getState(), 'confirm')
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true)
  await act(async () => button(t('解除跟踪')).click())
  expect(api.gitSetUpstream).not.toHaveBeenCalled()
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      message: t('解除上游确认', { branch: 'topic', upstream: 'team/deleted' }),
    }),
  )
  await act(async () => button(t('解除跟踪')).click())
  expect(api.gitSetUpstream).toHaveBeenCalledWith(root, 'topic', 'gone', null)
})

it('cancels a pending preview when the dialog closes', async () => {
  const request = vi
    .spyOn(api, 'gitUpstreamPreview')
    .mockImplementation(() => new Promise(() => {}))
  await act(async () =>
    renderer.render(<GitUpstreamDialog root={root} branch={branch} onClose={close} />),
  )
  expect(button(t('common.save')).disabled).toBe(true)
  await act(async () => renderer.render(null))
  expect(api.gitCancelRead).toHaveBeenCalledWith(request.mock.calls[0][3])
})
