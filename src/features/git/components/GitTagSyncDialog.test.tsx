import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../lib/ipc'
import { applyLocale } from '../i18n'
import { useGit } from '../store/git'
import { useTabs } from '../store/tabs'
import { useWorkspace } from '../store/workspace'
import GitTagSyncDialog from './GitTagSyncDialog'

const root = '/test/tag-sync'
let host: HTMLDivElement
let renderer: Root
let gitState: ReturnType<typeof useGit.getState>
let workspaceState: ReturnType<typeof useWorkspace.getState>
let tabsState: ReturnType<typeof useTabs.getState>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  gitState = useGit.getState()
  workspaceState = useWorkspace.getState()
  tabsState = useTabs.getState()
  useWorkspace.setState({
    roots: [{ id: root, name: 'Repo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({
    busy: null,
    refresh: vi.fn(async () => {}),
    loadBranches: vi.fn(async () => {}),
    invalidateBranches: vi.fn(),
  })
  useTabs.setState({ diffEpoch: { [root]: 0 }, bump: vi.fn() })
})

afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useGit.setState(gitState, true)
  useWorkspace.setState(workspaceState, true)
  useTabs.setState(tabsState, true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('previews and applies remote-authoritative tag additions, same-name updates and local removals', async () => {
  const close = vi.fn()
  const preview = {
    remote: 'origin',
    fingerprint: 'a'.repeat(64),
    localCount: 2,
    remoteCount: 2,
    added: 1,
    updated: 1,
    removed: 1,
    changes: [
      { name: 'new-tag', action: 'added' as const },
      { name: 'same-name', action: 'updated' as const },
      { name: 'local-only', action: 'removed' as const },
    ],
    omitted: [{ name: 'another-local-only', action: 'removed' as const }],
  }
  const remotes = vi.spyOn(api, 'gitRemotes').mockResolvedValue([
    {
      name: 'origin',
      url: 'https://example.invalid/upstream.git',
      fetchSnapshot: 'fetch-snapshot',
    },
  ])
  const previewTags = vi.spyOn(api, 'gitTagSyncPreview').mockResolvedValue(preview)
  const execute = vi.spyOn(api, 'gitTagSyncExecute').mockResolvedValue('')
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)

  await act(async () => renderer.render(<GitTagSyncDialog root={root} onClose={close} />))
  await vi.waitFor(() => expect(previewTags).toHaveBeenCalledOnce())

  expect(remotes).toHaveBeenCalledWith(root, expect.stringContaining('tag-sync-remotes:'))
  expect(previewTags).toHaveBeenCalledWith(
    root,
    'origin',
    'fetch-snapshot',
    expect.stringContaining('tag-sync:'),
  )
  expect(host.textContent).toContain('1 added, 1 updated, 1 removed')
  expect(host.textContent).toContain('Add · new-tag')
  expect(host.textContent).toContain('Update · same-name')
  expect(host.textContent).toContain('Remove locally · local-only')
  const omitted = host.querySelector<HTMLElement>('[data-tip-omitted="true"]')!
  expect(omitted.textContent).toBe('+ 1 more')
  expect(omitted.dataset.tip).toBe('Remove locally · another-local-only')

  const sync = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent?.trim() === 'Sync tags',
  )!
  expect(sync.disabled).toBe(false)
  await act(async () => sync.click())
  await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())
  expect(execute).toHaveBeenCalledWith(root, 'origin', 'fetch-snapshot', 'a'.repeat(64))
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce())
})

it('cancels stale reads and only previews the active repository with its own fetch snapshot', async () => {
  const remote = { name: 'origin', url: 'https://example.invalid/upstream.git' }
  const list = vi
    .spyOn(api, 'gitRemotes')
    .mockResolvedValueOnce([remote])
    .mockResolvedValueOnce([{ ...remote, fetchSnapshot: 'new-snapshot' }])
  const preview = vi.spyOn(api, 'gitTagSyncPreview').mockImplementation(() => new Promise(() => {}))
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  await act(async () => renderer.render(<GitTagSyncDialog root={root} onClose={() => {}} />))
  expect(preview).toHaveBeenCalledWith(root, remote.name, remote.url, expect.any(String))
  await act(async () => renderer.render(<GitTagSyncDialog root="/new" onClose={() => {}} />))
  expect(cancel).toHaveBeenCalledWith(list.mock.calls[0][1])
  expect(cancel).toHaveBeenCalledWith(preview.mock.calls[0][3])
  expect(preview).toHaveBeenCalledTimes(2)
  expect(preview).toHaveBeenLastCalledWith('/new', remote.name, 'new-snapshot', expect.any(String))
})
