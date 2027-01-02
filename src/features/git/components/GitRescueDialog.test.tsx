import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { currentNotice } from '../../../shared/notice'
import { applyLocale, t } from '../i18n'
import { api, type GitStatus } from '../lib/ipc'
import { comparisonApi } from '../lib/gitComparison'
import { rescueApi, type RescueEntry } from '../lib/gitRescue'
import { gitActionEnabled } from '../lib/gitActionAvailability'
import { useGit } from '../store/git'
import { useWorkspace } from '../store/workspace'
import { useTabs } from '../store/tabs'
import GitRescueDialog from './GitRescueDialog'

const root = '/test/rescue'
const head = 'a'.repeat(40),
  old = 'b'.repeat(40),
  earlier = 'c'.repeat(40)
const status: GitStatus = {
  isRepo: true,
  head,
  branch: 'main',
  staged: [{ status: 'M', path: 'staged' }],
  changes: [{ status: 'M', path: 'unstaged' }],
  untracked: [],
  conflicts: [],
  operation: null,
  pendingMessage: '',
  error: null,
  ahead: 0,
  behind: 0,
}
const entries: RescueEntry[] = [
  { sha: head, action: 'reset', subject: 'Latest', time: 100, after: null },
  { sha: old, action: 'beforeReset', subject: 'Before', time: 100, after: head },
  { sha: earlier, action: 'commit', subject: 'Earlier', time: 50, after: null },
]
let host: HTMLDivElement, renderer: Root
let git: ReturnType<typeof useGit.getState>,
  workspace: ReturnType<typeof useWorkspace.getState>,
  tabs: ReturnType<typeof useTabs.getState>
const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (b) => b.textContent === label || b.getAttribute('aria-label') === label,
  )!
const click = (element: HTMLElement) => act(async () => element.click())
async function chooseDiff(label: string) {
  await click(button(t('diff.view')))
  const items = [
    ...document.querySelectorAll<HTMLButtonElement>('[data-context-menu] [data-menu-index]'),
  ]
  expect(items.map((node) => node.textContent)).toEqual([
    t('diff.unified'),
    t('词级差异'),
    t('diff.split'),
    t('流式对比'),
    t('diff.blame'),
  ])
  await click(items.find((node) => node.textContent === label)!)
}
const mount = (value = status, onClose = vi.fn()) =>
  act(async () =>
    renderer.render(
      <GitRescueDialog
        root={root}
        status={value}
        branches={[
          {
            name: 'main',
            sha: head,
            kind: 'local',
            current: true,
            upstream: '',
            time: 100,
            subject: 'Latest',
          },
        ]}
        onClose={onClose}
      />,
    ),
  )
const preview = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(100)
  })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  git = useGit.getState()
  workspace = useWorkspace.getState()
  tabs = useTabs.getState()
  useWorkspace.setState({
    roots: [{ id: root, name: 'Demo', isGitRepo: true }],
    activeRootId: root,
  })
  useGit.setState({
    busy: null,
    statuses: { [root]: status },
    refresh: vi.fn(async () => {}),
    loadBranches: vi.fn(async () => {}),
    invalidateBranches: vi.fn(),
  })
  useTabs.setState({ diffEpoch: { [root]: 0 }, bump: vi.fn() })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitHistoryAction').mockResolvedValue('')
  vi.spyOn(rescueApi, 'page').mockResolvedValue({ entries, hasMore: false })
  vi.spyOn(comparisonApi, 'files').mockImplementation(async (_root, _id, pair) => ({
    resolved: pair,
    files: [],
    total: 0,
    snapshot: 'fixed',
    hasMore: false,
    added: 0,
    deleted: 0,
    fromOnly: null,
    toOnly: null,
  }))
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useGit.setState(git, true)
  useWorkspace.setState(workspace, true)
  useTabs.setState(tabs, true)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('previews the pre-reset SHA, requires a distinct name and creates without checkout', async () => {
  await mount()
  await preview()
  expect(comparisonApi.files).toHaveBeenCalledWith(
    root,
    expect.any(String),
    {
      from: { kind: 'commit', name: head },
      to: { kind: 'commit', name: old },
    },
    0,
    '',
  )
  expect(api.gitHistoryAction).not.toHaveBeenCalled()
  await click(button(t('从此提交新建分支')))
  const input = host.querySelector('input')!
  const type = (value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const create = button(t('仅创建，不切换'))
  for (const name of ['main', '  ', '@{-1}']) {
    await type(name)
    expect(create.disabled).toBe(true)
    expect(host.querySelector('header [role="alert"]')).not.toBeNull()
    expect(host.querySelector('footer [role="alert"]')).toBeNull()
  }
  await type('recover/feature')
  await click(host.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')!)
  expect(input.isConnected).toBe(true)
  expect(input.value).toBe('recover/feature')
  await click(create)
  expect(api.gitHistoryAction).toHaveBeenCalledExactlyOnceWith(root, {
    action: 'branch',
    sha: old,
    expectedHead: head,
    name: 'recover/feature',
    checkout: false,
  })
  expect(host.querySelector('header [role="status"]')?.textContent).toContain('recover/feature')
  expect(currentNotice()).toBeNull()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4000)
  })
  expect(host.querySelector('header [role="status"]')).toBeNull()
  expect(useGit.getState().refresh).toHaveBeenCalled()
})

it.each([true, false])(
  'keeps keyboard focus and Escape inside recovery when the branch form disappears (created=%s)',
  async (created) => {
    const onClose = vi.fn()
    await mount(status, onClose)
    await preview()
    await click(button(t('从此提交新建分支')))
    expect(document.activeElement).toBe(host.querySelector('input'))
    await click(button(t(created ? '仅创建，不切换' : 'common.cancel')))
    const target = created ? host.querySelector('footer button') : button(t('从此提交新建分支'))
    expect(document.activeElement).toBe(target)
    await act(async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
    })
    expect(onClose).toHaveBeenCalledOnce()
  },
)

it.each([
  [0, 0],
  [0, 1],
  [1, 1],
])(
  'keeps a full title and one HEAD → selected commit direction for %i/%i exclusive commits',
  async (fromOnly, toOnly) => {
    const subject = '草稿：保留币种和备注列'.repeat(20)
    vi.mocked(rescueApi.page).mockResolvedValue({
      entries: [{ ...entries[1], subject, after: earlier }],
      hasMore: false,
    })
    vi.mocked(comparisonApi.files).mockImplementation(async (_root, _id, resolved) => ({
      resolved,
      files: [],
      total: 0,
      snapshot: 'preview',
      hasMore: false,
      added: 0,
      deleted: 0,
      fromOnly,
      toOnly,
    }))
    await mount()
    await preview()
    const panel = host.querySelector<HTMLElement>('section[aria-labelledby]')!
    const heading = panel.querySelector('h3')!
    expect(panel.getAttribute('aria-labelledby')).toBe(heading.id)
    expect(heading.textContent).toBe(subject)
    expect(heading.title).toBe(subject)
    expect(panel.textContent!.split(old.slice(0, 9))).toHaveLength(2)
    expect(panel.textContent).toMatch(/HEAD.*→.*bbbbbbbbb/)
    expect(panel.textContent).not.toContain(earlier.slice(0, 9))
    expect(host.querySelector('button[aria-pressed="true"]')?.getAttribute('title')).toContain(
      `${old} → ${earlier}`,
    )
    expect(panel.querySelectorAll('button[aria-haspopup="menu"]')).toHaveLength(fromOnly + toOnly)
  },
)

it('filters only the selected rescue patch and never changes the recovery target', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const resolved = {
    from: { kind: 'commit', name: head },
    to: { kind: 'commit', name: old },
  } as const
  vi.mocked(comparisonApi.files).mockResolvedValueOnce({
    resolved,
    files: [{ path: 'notes.txt', status: 'M' }],
    total: 1,
    snapshot: 'preview',
    hasMore: false,
    added: 1,
    deleted: 1,
    fromOnly: 0,
    toOnly: 0,
  })
  const diff = vi
    .spyOn(comparisonApi, 'diff')
    .mockResolvedValue({ patch: '@@ -1 +1 @@\n-old\n+new\n', binary: false, truncated: false })
  await mount()
  await preview()
  await chooseDiff(t('流式对比'))
  expect(host.querySelector('.git-flow-ribbons path')).not.toBeNull()
  expect(diff).toHaveBeenCalledOnce()
  await click(button(t('忽略空白差异')))
  expect(diff).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    resolved,
    'notes.txt',
    true,
    false,
  )
  expect(comparisonApi.files).toHaveBeenCalledOnce()
  const blame = vi
    .spyOn(api, 'gitGraphBlame')
    .mockResolvedValue({ lines: ['new'], ranges: [], truncated: false })
  await chooseDiff(t('diff.blame'))
  expect(blame).toHaveBeenCalledExactlyOnceWith(
    root,
    expect.any(String),
    old,
    'notes.txt',
    expect.any(Boolean),
    false,
  )
  await click(button(t('git.compare.from', { name: 'HEAD' })))
  expect(blame).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    head,
    'notes.txt',
    expect.any(Boolean),
    false,
  )
  expect(button(t('从此提交新建分支')).disabled).toBe(false)
  expect(api.gitHistoryAction).not.toHaveBeenCalled()
  await click(button(t('从此提交新建分支')))
  await click(button(t('仅创建，不切换')))
  expect(api.gitHistoryAction).toHaveBeenCalledWith(
    root,
    expect.objectContaining({ sha: old, expectedHead: head, checkout: false }),
  )
})

it('keeps creation failures inside the header and clears them on selection without losing other notices', async () => {
  vi.mocked(api.gitHistoryAction).mockRejectedValueOnce(new Error('Branch exists'))
  await mount()
  await preview()
  await click(button(t('从此提交新建分支')))
  await click(button(t('仅创建，不切换')))
  expect(host.querySelector('header [role="alert"]')?.textContent).toBe('Branch exists')
  expect(host.querySelector('input')?.value).toBe('recover/' + old.slice(0, 9))
  expect(currentNotice()).toBeNull()
  await click(host.querySelector<HTMLButtonElement>('button[title*="Earlier"]')!)
  expect(host.querySelector('header [role="alert"]')).toBeNull()
  expect(host.querySelector('input')).toBeNull()
})

it('cancels abandoned previews and cannot use stale data for a missing commit', async () => {
  const files = vi.mocked(comparisonApi.files)
  files
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockRejectedValueOnce(new Error('Missing object'))
  await mount()
  await preview()
  await click(host.querySelector<HTMLButtonElement>('button[title*="Earlier"]')!)
  expect(api.gitCancelRead).toHaveBeenCalledWith(files.mock.calls[0][1])
  await preview()
  expect(host.textContent).toContain('Missing object')
  expect(button(t('从此提交新建分支')).disabled).toBe(true)
  expect(api.gitHistoryAction).not.toHaveBeenCalled()
})

it('keeps browsing available during a paused operation while guarding writes', async () => {
  const paused: GitStatus = {
    ...status,
    operation: { kind: 'rebase', label: 'Rebase', canSkip: true },
  }
  expect(gitActionEnabled('rescue', paused, null, true)).toBe(true)
  expect(gitActionEnabled('recover', paused, null, true)).toBe(false)
  await mount(paused)
  await preview()
  expect(comparisonApi.files).toHaveBeenCalledOnce()
  expect(button(t('从此提交新建分支')).disabled).toBe(true)
})
