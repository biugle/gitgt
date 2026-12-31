import { normalizePreferences, type Preferences } from '../../lib/settings'
import { act, useEffect } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { api as shellApi } from '../../lib/api'
import { forgetGitRepository, mountGitWorkspace } from './mount'
import { useGit } from './store/git'
import { useSettings } from './store/settings'
import { gitFilesNavigation, saveGitFilesNavigation } from './lib/gitFilesState'
import { gitGraphNavigation } from './lib/gitGraphState'
import { setAiBackground, setAiForeground } from '../ai/entry'
const counts = vi.hoisted(() => ({ mounted: 0, unmounted: 0 }))
const visibilityBridge = vi.hoisted(() => ({
  callback: undefined as ((visible: boolean) => void) | undefined,
  stop: vi.fn(),
  register: vi.fn(),
}))
vi.mock('../../lib/application-visibility', () => ({
  onApplicationVisibility: async (callback: (visible: boolean) => void) => {
    visibilityBridge.register()
    visibilityBridge.callback = callback
    return visibilityBridge.stop
  },
}))
vi.mock('./GitWorkspace', () => ({
  GitWorkspace: () => {
    useEffect(() => {
      counts.mounted++
      return () => {
        counts.unmounted++
      }
    }, [])
    return <div>Active repository</div>
  },
  forgetRepositoryNavigation: vi.fn(),
}))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  gitFilesNavigation.clear()
  gitGraphNavigation.clear()
  useGit.setState({ busy: null, temporaryIdentities: {} })
  visibilityBridge.register.mockClear()
  visibilityBridge.stop.mockClear()
  visibilityBridge.callback = undefined
  counts.mounted = 0
  counts.unmounted = 0
})
it('tombstones a hidden view, preserving drafts/scalars and restoring on show without retaining status data', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(shellApi, 'loadPreferences').mockResolvedValue(normalizePreferences({ locale: 'en' }))
  const host = document.createElement('div')
  document.body.append(host)
  const temporary = { name: 'Temporary', email: 'temporary@example.test' }
  useGit.getState().setTemporaryIdentity('/repo', temporary)
  let dispose!: () => void
  await act(async () => {
    dispose = mountGitWorkspace(host, {
      root: '/repo',
      name: 'Repo',
      locale: 'en',
      onWorktree: vi.fn(),
      onSettings: vi.fn(),
    })
  })
  expect(counts.mounted).toBe(1)
  saveGitFilesNavigation('/repo', {
    message: 'unfinished',
    amend: false,
    skipHooks: false,
    signOff: false,
    push: false,
    stagedMode: 'group',
    changesMode: 'tree',
    search: 'filter',
    width: 0.4,
    upper: 0.5,
  })
  gitGraphNavigation.set('/repo', {
    scope: 'all',
    branch: '',
    returnBranch: '',
    remote: true,
    ascending: false,
    search: 'author',
    selected: 'sha',
    offset: 0,
  })
  useGit.setState({
    statuses: {
      '/repo': {
        isRepo: true,
        branch: 'main',
        head: 'sha',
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
  })
  visibility.mockReturnValue('hidden')
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(counts.unmounted).toBe(1)
  expect(useGit.getState().statuses['/repo']).toBeUndefined()
  expect(useGit.getState().temporaryIdentities['/repo']).toEqual(temporary)
  expect(gitFilesNavigation.get('/repo')).toMatchObject({
    message: 'unfinished',
    stagedMode: 'group',
    changesMode: 'tree',
  })
  expect(gitGraphNavigation.get('/repo')?.search).toBe('author')
  visibility.mockReturnValue('visible')
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(counts.mounted).toBe(2)
  await act(async () => dispose())
  expect(useGit.getState().temporaryIdentities['/repo']).toEqual(temporary)
  forgetGitRepository('/repo')
  expect(useGit.getState().temporaryIdentities['/repo']).toBeUndefined()
})
it('defers reclamation while a modal or write is active and ignores late settings after disposal', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  let finish!: (value: Preferences) => void
  vi.spyOn(shellApi, 'loadPreferences').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const host = document.createElement('div')
  document.body.append(host)
  const before = useSettings.getState().fontSize
  let dispose!: () => void
  await act(async () => {
    dispose = mountGitWorkspace(host, {
      root: '/repo',
      name: 'Repo',
      locale: 'en',
      onWorktree: vi.fn(),
      onSettings: vi.fn(),
    })
  })
  await act(async () => dispose())
  await act(async () => finish(normalizePreferences({ fontSize: 24 })))
  expect(counts.mounted).toBe(0)
  expect(useSettings.getState().fontSize).toBe(before)
  vi.mocked(shellApi.loadPreferences).mockResolvedValue(normalizePreferences({ locale: 'en' }))
  visibility.mockReturnValue('visible')
  await act(async () => {
    dispose = mountGitWorkspace(host, {
      root: '/repo',
      name: 'Repo',
      locale: 'en',
      onWorktree: vi.fn(),
      onSettings: vi.fn(),
    })
  })
  const form = document.createElement('form')
  form.setAttribute('role', 'dialog')
  document.body.append(form)
  visibility.mockReturnValue('hidden')
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(counts.unmounted).toBe(0)
  form.remove()
  useGit.setState({ busy: 'commit' })
  await act(async () => window.dispatchEvent(new Event('git:busy')))
  expect(counts.unmounted).toBe(0)
  useGit.setState({ busy: null })
  await act(async () => window.dispatchEvent(new Event('git:busy')))
  expect(counts.unmounted).toBe(1)
  await act(async () => dispose())
})

it('registers one native visibility listener across repeated focus and preserves unsaved selections', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(shellApi, 'loadPreferences').mockResolvedValue(normalizePreferences({ locale: 'en' }))
  const host = document.createElement('div')
  document.body.append(host)
  let dispose!: () => void
  await act(async () => {
    dispose = mountGitWorkspace(host, {
      root: '/repo',
      name: 'Repo',
      locale: 'en',
      onWorktree: vi.fn(),
      onSettings: vi.fn(),
    })
  })
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('focus'))
  })
  expect(visibilityBridge.register).toHaveBeenCalledTimes(1)
  const draft = document.createElement('div')
  draft.dataset.gitNoSuspend = 'true'
  host.append(draft)
  await act(async () => visibilityBridge.callback?.(false))
  expect(counts.unmounted).toBe(0)
  draft.remove()
  await act(async () => window.dispatchEvent(new Event('git:busy')))
  expect(counts.unmounted).toBe(1)
  await act(async () => visibilityBridge.callback?.(true))
  expect(counts.mounted).toBe(2)
  expect(visibilityBridge.register).toHaveBeenCalledTimes(1)
  await act(async () => dispose())
  expect(visibilityBridge.stop).toHaveBeenCalledTimes(1)
})

it('keeps an explicit AI task alive while hidden and suspends the view after it completes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(shellApi, 'loadPreferences').mockResolvedValue(normalizePreferences({ locale: 'en' }))
  const root = '/ai-hidden-task'
  const host = document.createElement('div')
  document.body.append(host)
  let dispose!: () => void
  await act(async () => {
    dispose = mountGitWorkspace(host, {
      root,
      name: 'Repo',
      locale: 'en',
      onWorktree: vi.fn(),
      onSettings: vi.fn(),
    })
  })
  try {
    await act(async () => setAiForeground(root, 'explicit', 'chat'))
    await act(async () => visibilityBridge.callback?.(false))
    expect(counts.unmounted).toBe(0)
    await act(async () => setAiBackground(root, 'automatic', true))
    await act(async () => setAiForeground(root, 'explicit', null))
    expect(counts.unmounted).toBe(1)
  } finally {
    setAiBackground(root, 'automatic', false)
    await act(async () => dispose())
  }
})

it.each(['native-first', 'webview-first'] as const)(
  'restores the workspace after a portal dialog closes while hidden (%s)',
  async (order) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    vi.spyOn(shellApi, 'loadPreferences').mockResolvedValue(normalizePreferences({ locale: 'en' }))
    const host = document.createElement('div')
    document.body.append(host)
    let dispose!: () => void
    await act(async () => {
      dispose = mountGitWorkspace(host, {
        root: '/review',
        name: 'Review',
        locale: 'en',
        onWorktree: vi.fn(),
        onSettings: vi.fn(),
      })
    })
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.append(dialog)
    const showDocument = async (visible: boolean) => {
      visibility.mockReturnValue(visible ? 'visible' : 'hidden')
      await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    }
    const showNative = async (visible: boolean) =>
      act(async () => visibilityBridge.callback?.(visible))
    await showDocument(false)
    await showNative(false)
    expect(host.textContent).toContain('Active repository')
    dialog.remove()
    await act(async () => window.dispatchEvent(new Event('git:busy')))
    expect(host.dataset.gitSuspended).toBe('true')
    expect(host.textContent).toBe('')
    const [first, second] =
      order === 'native-first' ? [showNative, showDocument] : [showDocument, showNative]
    await first(true)
    expect(host.textContent).toBe('')
    await second(true)
    expect(host.textContent).toContain('Active repository')
    expect(host.dataset.gitSuspended).toBeUndefined()
    expect(counts.mounted).toBe(2)
    expect(visibilityBridge.register).toHaveBeenCalledOnce()
    await act(async () => dispose())
  },
)
