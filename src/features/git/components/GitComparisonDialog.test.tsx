import { useSettings } from '../store/settings'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { api } from '../lib/ipc'
import * as gitErrors from '../lib/gitErrors'
import {
  comparisonApi,
  comparisonPageSize,
  type GitComparison,
  type GitComparisonPage,
} from '../lib/gitComparison'
import GitComparisonDialog from './GitComparisonDialog'
import { useGitComparison } from './useGitComparison'

const root = '/comparison'
const first = 'a'.repeat(40),
  second = 'b'.repeat(40)
const pair: GitComparison = {
  from: { kind: 'remote', name: 'origin/main' },
  to: { kind: 'local', name: 'topic' },
}
const resolved: GitComparison = {
  from: { kind: 'commit', name: first },
  to: { kind: 'commit', name: second },
}
const page: GitComparisonPage = {
  resolved,
  snapshot: 'frozen',
  files: [
    { path: 'code.ts', status: 'M' },
    { path: 'logo.png', status: 'A' },
  ],
  total: 2,
  added: 9,
  deleted: 4,
  fromOnly: 1,
  toOnly: 2,
  hasMore: false,
}
let host: HTMLElement, renderer: Root
const close = vi.fn()
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (node) =>
      node.getAttribute('aria-label') === label ||
      node.title === label ||
      node.textContent === label,
  )!
const click = (node: HTMLElement) => act(async () => node.click())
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
const mount = (initial = pair) =>
  act(async () =>
    renderer.render(<GitComparisonDialog root={root} initial={initial} onClose={close} />),
  )
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(comparisonApi, 'files').mockResolvedValue(page)
  vi.spyOn(comparisonApi, 'history').mockResolvedValue({
    fromOnly: 1,
    toOnly: 2,
    commonBase: 'c'.repeat(40),
    baseIssue: null,
  })
  vi.spyOn(comparisonApi, 'diff').mockResolvedValue({
    encoding: 'UTF-8',
    eol: 'CRLF',
    patch: '@@ -1 +1 @@\n-old\n+new',
    binary: false,
    truncated: false,
  })
  vi.spyOn(comparisonApi, 'image').mockResolvedValue({
    mime: 'image/png',
    before: { data: null, skipped: false },
    after: { data: null, skipped: false },
  })
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  close.mockClear()
})
it('uses pinned endpoints, cancels abandoned patches, and skips text reads for images', async () => {
  let late!: (data: { patch: string; binary: boolean; truncated: boolean }) => void
  const diff = vi.mocked(comparisonApi.diff).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        late = resolve
      }),
  )
  await mount()
  expect(diff).toHaveBeenCalledWith(root, expect.any(String), resolved, 'code.ts', false, false)
  expect(host.querySelector('.git-motion-pending')?.textContent).toBe(t('diff.loading'))
  await click(button('logo.png'))
  expect(button(t('忽略空白差异'))).toBeUndefined()
  expect(api.gitCancelRead).toHaveBeenCalledWith(diff.mock.calls[0][1])
  expect(comparisonApi.image).toHaveBeenCalledWith(
    root,
    expect.any(String),
    resolved,
    'logo.png',
    expect.any(Number),
  )
  await act(async () => late({ patch: 'obsolete', binary: false, truncated: false }))
  expect(host.textContent).not.toContain('obsolete')
  expect(diff).toHaveBeenCalledOnce()
  await click(button(t('git.compare.swap')))
  expect(comparisonApi.files).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    { from: pair.to, to: pair.from },
    0,
    '',
    'tips',
    { skipCounts: true },
  )
  expect(api.gitCancelRead).toHaveBeenCalledWith(vi.mocked(comparisonApi.image).mock.calls[0][1])
})
it('pages files within one snapshot and retries a stale list from the beginning', async () => {
  const read = vi
    .mocked(comparisonApi.files)
    .mockResolvedValueOnce({ ...page, total: 101, hasMore: true })
    .mockRejectedValueOnce('stale listing')
  await mount()
  await click(button(t('git.tracking.next')))
  expect(read).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    pair,
    comparisonPageSize,
    page.snapshot,
    'tips',
    { skipCounts: true },
  )
  expect(host.textContent).toContain('stale listing')
  expect(host.querySelector('.git-motion-pending')).toBeNull()
  expect(host.querySelector('[title="code.ts"]')).toBeNull()
  await click(button(t('git.refreshTip')))
  expect(read).toHaveBeenLastCalledWith(root, expect.any(String), pair, 0, '', 'tips', {
    skipCounts: true,
  })
  expect(host.querySelector('[title="code.ts"]')).not.toBeNull()
})
it('separates untracked files and offers no staging or checkout actions', async () => {
  const initial: GitComparison = { from: pair.from, to: { kind: 'worktree' } }
  vi.mocked(comparisonApi.files).mockResolvedValue({
    ...page,
    resolved: initial,
    files: [...page.files, { path: 'local.txt', status: '??' }],
    total: 3,
    fromOnly: null,
    toOnly: null,
  })
  await mount(initial)
  expect(button(t('git.compare.reviewTitle')).disabled).toBe(false)
  expect(button(t('git.compare.workspaceTitle')).getAttribute('aria-pressed')).toBe('true')
  expect(host.textContent).toContain(t('git.compare.workspaceTitle'))
  expect(host.textContent).not.toContain(t('git.compare.common'))
  expect(comparisonApi.history).not.toHaveBeenCalled()
  expect(host.textContent).toContain(t('git.section.untracked'))
  await click(button('local.txt'))
  expect(comparisonApi.diff).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    initial,
    'local.txt',
    false,
    false,
  )
  await act(async () =>
    button('local.txt').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })),
  )
  expect(document.querySelector('[data-context-menu]')).toBeNull()
  await click(host.querySelector<HTMLButtonElement>('.git-picker')!)
  expect(document.querySelector('[data-context-menu]')?.textContent).not.toContain(
    t('diff.worktree'),
  )
})
it('reads unique commits on demand for each direction without changing either comparison side', async () => {
  const read = vi.spyOn(comparisonApi, 'commits').mockResolvedValue({
    commits: [{ sha: second, subject: 'unique', author: 'Author', time: 3 }],
    hasMore: false,
  })
  await mount()
  expect(read).not.toHaveBeenCalled()
  for (const side of ['from', 'to'] as const) {
    const label = t(
      'git.tracking.exclusive',
      side === 'from'
        ? { source: 'origin/main', target: 'topic' }
        : { source: 'topic', target: 'origin/main' },
    )
    await click(button(label))
    expect(read).toHaveBeenLastCalledWith(root, expect.any(String), page.resolved, side, 0)
    expect(document.querySelector('[data-context-menu]')?.textContent).toContain('unique')
    await act(async () =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
    )
    expect(close).not.toHaveBeenCalled()
  }
  expect(comparisonApi.files).toHaveBeenCalledOnce()
})
it('chooses a tag by full name without opening the tag editor', async () => {
  const read = vi.spyOn(api, 'gitTagPage').mockResolvedValue({
    tags: [{ kind: 'local', name: 'v1.0', sha: first, commit: second }],
    hasMore: false,
  })
  await mount()
  expect(read).not.toHaveBeenCalled()
  await click(host.querySelector<HTMLButtonElement>('.git-picker')!)
  await click(button(t('git.graph.tagLabel')))
  await click(button('v1.0'))
  expect(comparisonApi.files).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    { from: { kind: 'tag', name: 'v1.0' }, to: pair.to },
    0,
    '',
    'tips',
    { skipCounts: true },
  )
  expect(close).not.toHaveBeenCalled()
})

it('filters only the pinned review patch, cancels obsolete reads and restores the original text', async () => {
  const ancestor = 'c'.repeat(40)
  const effective = { from: { kind: 'commit', name: ancestor }, to: resolved.to }
  const read = vi
    .mocked(comparisonApi.files)
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ...page, mergeBase: ancestor })
  await mount()
  const diff = vi
    .mocked(comparisonApi.diff)
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ patch: '', binary: false, truncated: false })
  await click(button(t('git.compare.reviewTitle')))
  const id = diff.mock.calls.at(-1)![1]
  await click(button(t('忽略空白差异')))
  expect(api.gitCancelRead).toHaveBeenCalledWith(id)
  expect(diff).toHaveBeenLastCalledWith(root, expect.any(String), effective, 'code.ts', true, false)
  expect(host.textContent).toContain(t('忽略空白后没有文本差异'))
  await click(button(t('显示全部差异')))
  expect(diff).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    effective,
    'code.ts',
    false,
    false,
  )
  expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe('new')
  expect(read).toHaveBeenCalledTimes(2)
})

it('reviews files and images from the merge base and keeps exclusive commits pinned to both tips', async () => {
  const ancestor = 'c'.repeat(40)
  const effective = { from: { kind: 'commit', name: ancestor }, to: resolved.to }
  const read = vi
    .mocked(comparisonApi.files)
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ...page, mergeBase: ancestor })
    .mockResolvedValueOnce({
      ...page,
      mergeBase: ancestor,
      resolved: { from: resolved.to, to: resolved.from },
    })
  const commits = vi
    .spyOn(comparisonApi, 'commits')
    .mockResolvedValue({ commits: [], hasMore: false })
  await mount()
  await click(button('logo.png'))
  await click(button(t('git.compare.reviewTitle')))
  expect(read).toHaveBeenLastCalledWith(root, expect.any(String), pair, 0, '', 'base', {
    skipCounts: true,
  })
  expect(host.textContent).toContain(
    t('分支审查文件范围', { name: 'topic', base: ancestor.slice(0, 8) }),
  )
  expect(host.textContent).toContain(t('git.compare.reviewTitle'))
  const legend = host.querySelector('[dir="ltr"]')!
  expect(host.textContent).toContain(first.slice(0, 8))
  expect(legend.textContent).toContain(ancestor.slice(0, 8))
  expect(host.textContent).toContain(second.slice(0, 8))
  expect(comparisonApi.image).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    effective,
    'logo.png',
    expect.any(Number),
  )
  await click(button('code.ts'))
  expect(comparisonApi.diff).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    effective,
    'code.ts',
    false,
    false,
  )
  await click(button(t('git.tracking.exclusive', { source: 'origin/main', target: 'topic' })))
  expect(commits).toHaveBeenLastCalledWith(root, expect.any(String), resolved, 'from', 0)
  await click(button(t('git.compare.swap')))
  expect(host.textContent).toContain(
    t('分支审查文件范围', { name: 'origin/main', base: ancestor.slice(0, 8) }),
  )
  expect(comparisonApi.diff).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    { ...effective, to: resolved.from },
    'code.ts',
    false,
    false,
  )
})

it('abandons stale pages when switching modes and only returns to direct comparison explicitly', async () => {
  let complete!: (p: GitComparisonPage) => void
  const read = vi
    .mocked(comparisonApi.files)
    .mockResolvedValueOnce({ ...page, total: 101, hasMore: true })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    .mockRejectedValueOnce('ambiguous base')
  await mount()
  await click(button(t('git.tracking.next')))
  await click(button(t('git.compare.reviewTitle')))
  expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[1][1])
  expect(read).toHaveBeenLastCalledWith(root, expect.any(String), pair, 0, '', 'base', {
    skipCounts: true,
  })
  await act(async () => complete(page))
  expect(host.textContent).toContain('ambiguous base')
  expect(host.textContent).not.toContain('code.ts')
  await click(button(t('git.compare.tips')))
  expect(host.textContent).toContain('code.ts')
})

it.each(['from', 'to'] as const)(
  'restores the revision replaced on the %s side after swapping the working tree',
  async (side) => {
    const read = vi.mocked(comparisonApi.files)
    const tree = { kind: 'worktree' } as const
    await mount()
    await click(button(t('git.compare.reviewTitle')))
    read.mockResolvedValue({
      ...page,
      resolved: { ...resolved, [side]: tree },
      fromOnly: null,
      toOnly: null,
    })
    if (side === 'from') {
      await click(host.querySelector<HTMLButtonElement>('.git-picker')!)
      await click(button(t('diff.worktree')))
    } else {
      await click(button(t('git.compare.workspaceTitle')))
    }
    expect(read).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      { ...pair, [side]: tree },
      0,
      '',
      'tips',
      { skipCounts: true },
    )
    expect(button(t('git.compare.workspaceTitle')).getAttribute('aria-pressed')).toBe('true')
    expect(button(t('git.compare.tips')).getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('[aria-haspopup="menu"][aria-expanded="true"]')).toBeNull()
    await click(button(t('git.compare.swap')))
    read.mockResolvedValue({
      ...page,
      mergeBase: 'c'.repeat(40),
      resolved: { from: resolved.to, to: resolved.from },
    })
    await click(button(t('git.compare.reviewTitle')))
    expect(read).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      { from: pair.to, to: pair.from },
      0,
      '',
      'base',
      { skipCounts: true },
    )
    expect(button(t('git.compare.reviewTitle')).getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1)
  },
)

it.each(['tips', 'base'] as const)(
  'requires a real second revision before leaving a single working tree comparison for %s',
  async (mode) => {
    const tree = { kind: 'worktree' } as const
    const read = vi.mocked(comparisonApi.files).mockResolvedValueOnce({
      ...page,
      resolved: { from: resolved.from, to: tree },
      fromOnly: null,
      toOnly: null,
    })
    vi.spyOn(api, 'gitBranchPage').mockResolvedValue({
      current: 'main',
      head: second,
      detached: false,
      remotes: [],
      branches: [],
      hasMore: false,
      nextCursor: '',
    })
    const tags = vi.spyOn(api, 'gitTagPage').mockResolvedValue({
      tags: [{ kind: 'local', name: 'v1.0', sha: first, commit: second }],
      hasMore: false,
    })
    await mount({ from: pair.from, to: tree })
    const switcher = button(t(mode === 'base' ? 'git.compare.reviewTitle' : 'git.compare.tips'))
    await click(switcher)
    expect(tags).not.toHaveBeenCalled()
    const nested = host.querySelectorAll('[role="dialog"]')[1]
    await act(async () =>
      nested.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    )
    expect(read).toHaveBeenCalledOnce()
    expect(button(t('git.compare.workspaceTitle')).getAttribute('aria-pressed')).toBe('true')
    expect(close).not.toHaveBeenCalled()
    await click(switcher)
    await click(button(t('git.graph.tagLabel')))
    await click(button('v1.0'))
    expect(read).toHaveBeenLastCalledWith(
      root,
      expect.any(String),
      { from: pair.from, to: { kind: 'tag', name: 'v1.0' } },
      0,
      '',
      mode,
      { skipCounts: true },
    )
    expect(switcher.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1)
  },
)

it('distinguishes same-named refs and a clean review from identical file trees', async () => {
  const selected: GitComparison = { from: { kind: 'tag', name: 'topic' }, to: pair.to }
  vi.mocked(comparisonApi.files).mockResolvedValue({
    ...page,
    total: 0,
    files: [],
    added: 0,
    deleted: 0,
  })
  await mount(selected)
  expect(host.textContent).toContain(t('git.compare.same'))
  const tag = t('git.graph.tagLabel') + ' · topic',
    branch = t('git.repo.typeLocal') + ' · topic'
  for (const [source, target] of [
    [tag, branch],
    [branch, tag],
  ])
    expect(button(t('git.tracking.exclusive', { source, target }))).toBeDefined()
  vi.mocked(comparisonApi.files).mockResolvedValue({
    ...page,
    total: 0,
    files: [],
    added: 0,
    deleted: 0,
    mergeBase: second,
  })
  await click(button(t('git.compare.reviewTitle')))
  expect(host.textContent).toContain(t('分支审查无净变化'))
  expect(host.textContent).not.toContain(t('git.compare.same'))
  expect(comparisonApi.diff).not.toHaveBeenCalled()
})

function ComparisonEntries({ path, unborn }: { path: string; unborn: boolean }) {
  const comparison = useGitComparison(path)
  const entry = comparison.branchItem(
    { kind: 'remote', name: 'origin/main' },
    'topic',
    unborn ? undefined : second,
  )
  return (
    <>
      {entry.type !== 'separator' && <button onClick={entry.onClick}>{entry.label}</button>}
      {comparison.dialog}
    </>
  )
}

it('shares a single comparison dialog across entry points and discards sessions on close or project change', async () => {
  let complete!: (data: GitComparisonPage) => void
  const read = vi
    .mocked(comparisonApi.files)
    .mockResolvedValueOnce(page)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    .mockResolvedValueOnce({
      ...page,
      resolved: { from: resolved.from, to: { kind: 'worktree' } },
      fromOnly: null,
      toOnly: null,
    })
  const show = (path: string, unborn = false) =>
    act(async () => renderer.render(<ComparisonEntries path={path} unborn={unborn} />))
  const dialogs = () => document.querySelectorAll('[role="dialog"]')
  await show(root)
  await click(button(t('打开版本对比')))
  expect(dialogs()).toHaveLength(1)
  expect(read).toHaveBeenLastCalledWith(root, expect.any(String), pair, 0, '', 'tips', {
    skipCounts: true,
  })
  await click(button(t('git.compare.reviewTitle')))
  const pending = read.mock.calls[1]
  await show(root, true)
  await click(button(t('打开版本对比')))
  expect(dialogs()).toHaveLength(1)
  expect(api.gitCancelRead).toHaveBeenCalledWith(pending[1])
  expect(read).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    { from: pair.from, to: { kind: 'worktree' } },
    0,
    '',
    'tips',
    { skipCounts: true },
  )
  await act(async () => complete({ ...page, mergeBase: 'c'.repeat(40) }))
  expect(button(t('git.compare.reviewTitle')).disabled).toBe(false)
  expect(button(t('git.compare.workspaceTitle')).getAttribute('aria-pressed')).toBe('true')
  expect(document.body.textContent).not.toContain('cccccccc')
  await click(button(t('common.close')))
  expect(dialogs()).toHaveLength(0)
  await show(root)
  await click(button(t('打开版本对比')))
  expect(dialogs()).toHaveLength(1)
  expect(button(t('git.compare.tips')).getAttribute('aria-pressed')).toBe('true')
  expect(button(t('git.compare.reviewTitle')).disabled).toBe(false)
  await show('/other')
  await show(root)
  expect(dialogs()).toHaveLength(0)
  expect(read).toHaveBeenCalledTimes(4)
})

it('never offers a stale commit after a failed search and cancels the nested picker on Escape', async () => {
  vi.useFakeTimers()
  const report = vi.spyOn(gitErrors, 'reportGitError').mockImplementation(() => {})
  const read = vi
    .spyOn(api, 'gitGraphPage')
    .mockResolvedValueOnce({
      commits: [
        { sha: first, subject: 'previous result', parents: [], author: 'A', time: 1, email: '' },
      ],
      branches: [],
      refs: [],
      branch: 'main',
      head: first,
      snapshot: 'snapshot',
      offset: 0,
      hasMore: false,
      total: 1,
    })
    .mockRejectedValueOnce(new Error('Picker failed'))
    .mockRejectedValueOnce({ code: 'git.readCancelled', params: {} })
    .mockImplementationOnce(() => new Promise(() => {}))
  const debounce = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(160)
    })
  try {
    await mount()
    const trigger = host.querySelector<HTMLButtonElement>('.git-picker')!
    await click(trigger)
    await click(button(t('git.graph.commitLabel')))
    await debounce()
    expect(host.textContent).toContain('previous result')
    const input = host.querySelector<HTMLInputElement>('input')!
    const search = (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          value,
        )
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    await search('failed')
    await debounce()
    expect(report).toHaveBeenCalledOnce()
    expect(host.textContent).not.toContain('previous result')
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Picker failed')
    await click(button(t('common.retry')))
    await debounce()
    expect(read.mock.calls[2][2]).toEqual(read.mock.calls[1][2])
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      t('error.git.readCancelled'),
    )
    expect(host.textContent).not.toContain(t('git.graph.empty'))
    expect(report).toHaveBeenCalledOnce()
    await click(button(t('common.retry')))
    await debounce()
    expect(read.mock.calls[3][2]).toEqual(read.mock.calls[1][2])
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls[3][1])
    expect(close).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger)
    expect(comparisonApi.files).toHaveBeenCalledOnce()
  } finally {
    vi.useRealTimers()
  }
})

it('shows files before the history walk and reuses one frozen summary across pages, swaps and review', async () => {
  const ancestor = 'd'.repeat(40)
  const summary = { fromOnly: 127, toOnly: 12345, commonBase: ancestor, baseIssue: null }
  let finish!: (data: typeof summary) => void
  const counts = vi.mocked(comparisonApi.history).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const read = vi
    .mocked(comparisonApi.files)
    .mockResolvedValueOnce({ ...page, total: 101, hasMore: true })
    .mockResolvedValueOnce({ ...page, total: 101 })
    .mockResolvedValueOnce({ ...page, resolved: { from: resolved.to, to: resolved.from } })
    .mockResolvedValueOnce({
      ...page,
      mergeBase: ancestor,
      resolved: { from: resolved.to, to: resolved.from },
    })
  const commits = vi
    .spyOn(comparisonApi, 'commits')
    .mockResolvedValue({ commits: [], hasMore: false })
  await mount()
  expect(counts).toHaveBeenCalledWith(root, expect.any(String), resolved)
  expect(host.textContent).toContain(t('统计对比提交'))
  expect(host.textContent).toContain('code.ts')
  expect(comparisonApi.diff).toHaveBeenCalledOnce()
  await act(async () => finish(summary))
  expect(host.textContent).toContain(t('仅右侧提交数', { count: '12,345' }))
  expect(host.textContent).toContain(t('git.compare.common'))
  expect(host.textContent).toContain(ancestor.slice(0, 8))
  expect(host.textContent).toContain(t('对比文件范围', { from: 'origin/main', to: 'topic' }))
  expect(commits).not.toHaveBeenCalled()
  await click(button(t('git.tracking.next')))
  await click(button(t('git.compare.swap')))
  await click(button(t('git.compare.reviewTitle')))
  expect(host.textContent).toContain(t('仅左侧提交数', { count: '12,345' }))
  expect(host.textContent).toContain(t('仅右侧提交数', { count: 127 }))
  expect(counts).toHaveBeenCalledOnce()
  expect(read).toHaveBeenCalledTimes(4)
  await click(button(t('git.refreshTip')))
  expect(counts).toHaveBeenCalledTimes(2)
})

it('drops abandoned counts, keeps file previews after failure and retries only the current summary', async () => {
  let reject!: (reason: unknown) => void
  const counts = vi
    .mocked(comparisonApi.history)
    .mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail
        }),
    )
    .mockRejectedValueOnce('count failed')
  await mount()
  vi.mocked(comparisonApi.files).mockResolvedValueOnce({
    ...page,
    resolved: { from: resolved.to, to: resolved.from },
  })
  await click(button(t('git.compare.swap')))
  expect(api.gitCancelRead).toHaveBeenCalledWith(counts.mock.calls[0][1])
  expect(host.textContent).toContain('count failed')
  expect(host.textContent).toContain('code.ts')
  await click(button(t('common.retry')))
  await act(async () => reject('abandoned'))
  expect(counts).toHaveBeenCalledTimes(3)
  expect(counts).toHaveBeenLastCalledWith(root, expect.any(String), {
    from: resolved.to,
    to: resolved.from,
  })
  expect(host.textContent).not.toContain('abandoned')
  expect(host.textContent).not.toContain('count failed')
  expect(comparisonApi.files).toHaveBeenCalledTimes(2)
  expect(comparisonApi.diff).toHaveBeenCalledTimes(2)
})

it.each([
  ['multiple', '历史多个交点'],
  ['shallow', '浅克隆交点未知'],
  ['unrelated', '历史没有交点'],
] as const)(
  'does not draw or offer a false shared point for %s histories',
  async (baseIssue, key) => {
    vi.mocked(comparisonApi.history).mockResolvedValue({
      fromOnly: 1,
      toOnly: 2,
      baseIssue,
      commonBase: null,
    })
    await mount()
    expect(host.textContent).toContain(t(key))
    expect(host.querySelector('canvas')).toBeNull()
    expect(host.textContent).toContain('code.ts')
    expect(host.textContent).toContain(t('仅左侧提交数', { count: 1 }))
  },
)

it('distinguishes an identical commit from an ancestor, and jumps to the exact common SHA', async () => {
  vi.mocked(comparisonApi.files).mockResolvedValueOnce({
    ...page,
    resolved: { from: resolved.from, to: resolved.from },
    total: 0,
    files: [],
  })
  await mount()
  expect(comparisonApi.history).not.toHaveBeenCalled()
  expect(host.textContent).toContain(t('两侧相同提交'))
  expect(host.querySelector('canvas')).toBeNull()
  vi.mocked(comparisonApi.history).mockResolvedValue({
    fromOnly: 0,
    toOnly: 2,
    commonBase: first,
    baseIssue: null,
  })
  await click(button(t('git.refreshTip')))
  expect(host.textContent).toContain(t('左侧都在右侧'))
  expect(host.textContent).not.toContain(t('两侧相同提交'))
  const jump = vi.fn()
  window.addEventListener('git:graph-jump', jump)
  try {
    await click(button(t('git.graph.jump') + ' · ' + first))
    expect(close).toHaveBeenCalledOnce()
    expect(jump.mock.calls[0][0].detail).toMatchObject({ root, sha: first })
  } finally {
    window.removeEventListener('git:graph-jump', jump)
  }
})

const blamePage = { lines: ['first', 'second', 'third'], ranges: [], truncated: false }
const blameSides = () => [
  ...host.querySelectorAll<HTMLButtonElement>(
    `[role="group"][aria-label="${t('diff.blame')}"] button`,
  ),
]

it.each(['branches', 'commits', 'review', 'worktree'])(
  'offers the same text controls in %s comparison, without extra reads',
  async (kind) => {
    const previous = useSettings.getState().gitSyntaxHighlight
    const target: GitComparison =
      kind === 'worktree'
        ? { from: resolved.from, to: { kind: 'worktree' } }
        : kind === 'commits'
          ? resolved
          : pair
    vi.spyOn(api, 'gitGraphBlame').mockResolvedValue(blamePage)
    try {
      await mount(target)
      if (kind === 'review') await click(button(t('git.compare.reviewTitle')))
      expect(button(t('语法高亮'))).toBeUndefined()
      expect(host.querySelector('[data-preview-encoding]')).toBeNull()
      expect(vi.mocked(comparisonApi.diff).mock.calls.at(-1)?.at(-1)).toBe(false)
      await act(async () => useSettings.setState({ builtinTextEditor: true }))
      expect(vi.mocked(comparisonApi.diff).mock.calls.at(-1)?.at(-1)).toBe(true)
      const reads = vi.mocked(comparisonApi.diff).mock.calls.length
      await act(async () => useSettings.setState({ gitSyntaxHighlight: true }))
      const syntax = () => button(t('语法高亮'))
      const format = host.querySelector('[data-preview-encoding]')!
      expect(format.textContent).toContain('UTF-8 · CRLF')
      expect(format.lastElementChild).toBe(syntax())
      expect(format.parentElement!.nextElementSibling).toBe(button(t('忽略空白差异')))
      await chooseDiff(t('词级差异'))
      expect(host.querySelector('[data-diff-pane="word"] .diff-edited-new')?.textContent).toBe(
        'new',
      )
      expect(button(t('切换为上下排列'))).toBeUndefined()
      await chooseDiff(t('diff.split'))
      const old = host.querySelector('[data-diff-pane="old"]')!
      const assertOrientation = (stacked: boolean) => {
        const label = t(stacked ? '切换为左右排列' : '切换为上下排列')
        const toggle = button(label)
        expect(toggle.getAttribute('data-tip')).toBe(label)
        expect(old.parentElement?.classList.contains('flex-col')).toBe(stacked)
        expect(toggle.querySelector('svg')?.classList.contains('rotate-90')).toBe(!stacked)
      }
      assertOrientation(false)
      await click(button(t('切换为上下排列')))
      expect(host.querySelector('[data-diff-pane="old"]')).toBe(old)
      assertOrientation(true)
      await click(button(t('切换为左右排列')))
      assertOrientation(false)
      await chooseDiff(t('流式对比'))
      expect(button(t('切换为上下排列'))).toBeUndefined()
      expect(host.querySelector('.git-flow-ribbons path')).not.toBeNull()
      expect(syntax().getAttribute('aria-pressed')).toBe('false')
      await click(syntax())
      expect(syntax().getAttribute('aria-pressed')).toBe('true')
      await chooseDiff(t('diff.blame'))
      expect(syntax().getAttribute('aria-pressed')).toBe('false')
      await click(syntax())
      await click(blameSides()[0])
      expect(syntax().getAttribute('aria-pressed')).toBe('false')
      expect(comparisonApi.diff).toHaveBeenCalledTimes(reads)
      await click(button('logo.png'))
      expect(syntax()).toBeUndefined()
      await act(async () => useSettings.setState({ showFileEncoding: false }))
      await click(button('code.ts'))
      expect(vi.mocked(comparisonApi.diff).mock.calls.at(-1)?.at(-1)).toBe(false)
      expect(host.querySelector('[data-preview-encoding] span.text-3xs')).toBeNull()
      expect(syntax()).toBeTruthy()
    } finally {
      await act(async () =>
        useSettings.setState({
          gitSyntaxHighlight: previous,
          builtinTextEditor: false,
          showFileEncoding: true,
        }),
      )
    }
  },
)

it('loads only the chosen side, keeps changed line numbers exact and restores the whitespace choice', async () => {
  const blame = vi.spyOn(api, 'gitGraphBlame').mockResolvedValue(blamePage)
  vi.mocked(comparisonApi.diff).mockResolvedValue({
    patch: '@@ -1 +2 @@\n-first\n+second',
    binary: false,
    truncated: false,
  })
  await mount()
  expect(blame).not.toHaveBeenCalled()
  await click(button(t('忽略空白差异')))
  await chooseDiff(t('diff.blame'))
  expect(blame).toHaveBeenCalledExactlyOnceWith(
    root,
    expect.any(String),
    second,
    'code.ts',
    expect.any(Boolean),
    false,
  )
  expect(host.querySelector('[data-blame-changed] .diff-selectable')?.textContent).toBe('second')
  expect(button(t('忽略空白差异'))).toBeUndefined()
  expect(vi.mocked(comparisonApi.diff).mock.calls.map((args) => args[4])).toEqual([
    false,
    true,
    false,
  ])
  await click(blameSides()[0])
  expect(blame).toHaveBeenLastCalledWith(
    root,
    expect.any(String),
    first,
    'code.ts',
    expect.any(Boolean),
    false,
  )
  expect(host.querySelector('[data-blame-changed] .diff-selectable')?.textContent).toBe('first')
  await chooseDiff(t('diff.split'))
  expect(button(t('忽略空白差异')).getAttribute('aria-pressed')).toBe('true')
  expect(blame).toHaveBeenCalledTimes(2)
  expect(comparisonApi.files).toHaveBeenCalledTimes(1)
  expect(vi.mocked(comparisonApi.diff).mock.calls.map((args) => args[4])).toEqual([
    false,
    true,
    false,
    true,
  ])
})

it('uses the merge base rather than the left tip for review and cancels each abandoned side', async () => {
  const base = 'c'.repeat(40)
  const blame = vi.spyOn(api, 'gitGraphBlame').mockImplementation(() => new Promise(() => {}))
  await mount()
  vi.mocked(comparisonApi.files).mockResolvedValueOnce({ ...page, mergeBase: base })
  await click(button(t('git.compare.reviewTitle')))
  await chooseDiff(t('diff.blame'))
  expect(blameSides()[0].textContent).toContain(t('git.compare.common'))
  await click(blameSides()[0])
  expect(blame.mock.calls.map((args) => args[2])).toEqual([second, base])
  expect(api.gitCancelRead).toHaveBeenCalledWith(blame.mock.calls[0][1])
  await click(button('logo.png'))
  expect(api.gitCancelRead).toHaveBeenCalledWith(blame.mock.calls[1][1])
  expect(button(t('diff.view'))).toBeUndefined()
  expect(blame).toHaveBeenCalledTimes(2)
})

it.each([
  ['A', false, second],
  ['D', false, first],
  ['??', false, null],
  ['??', true, null],
] as const)('shows only the existing version of %s (reversed=%s)', async (status, reverse, sha) => {
  const worktree = { kind: 'worktree' } as const
  const endpoints =
    status !== '??'
      ? resolved
      : reverse
        ? { from: worktree, to: resolved.from }
        : { from: resolved.from, to: worktree }
  vi.mocked(comparisonApi.files).mockResolvedValue({
    ...page,
    resolved: endpoints,
    files: [{ status, path: 'one.txt' }],
    total: 1,
  })
  vi.mocked(comparisonApi.diff).mockResolvedValue({
    patch: reverse
      ? 'deleted file mode 100644\n@@ -1 +0,0 @@\n-first'
      : 'new file mode 100644\n@@ -0,0 +1 @@\n+first',
    binary: false,
    truncated: false,
  })
  const blame = vi.spyOn(api, 'gitGraphBlame').mockResolvedValue(blamePage)
  await mount(endpoints)
  await chooseDiff(t('diff.blame'))
  expect(blameSides()).toHaveLength(0)
  expect(blame).toHaveBeenCalledExactlyOnceWith(
    root,
    expect.any(String),
    sha,
    'one.txt',
    expect.any(Boolean),
    false,
  )
})

it.each([true, false])(
  'allows inspecting both versions of an untracked replacement (reversed=%s)',
  async (reverse) => {
    const worktree = { kind: 'worktree' } as const
    const endpoints = reverse
      ? { from: worktree, to: resolved.from }
      : { from: resolved.from, to: worktree }
    vi.mocked(comparisonApi.files).mockResolvedValue({
      ...page,
      resolved: endpoints,
      files: [{ status: '??', path: 'local.txt' }],
      total: 1,
    })
    const blame = vi.spyOn(api, 'gitGraphBlame').mockResolvedValue(blamePage)
    await mount(endpoints)
    await chooseDiff(t('diff.blame'))
    await click(blameSides()[0])
    expect(blame.mock.calls.map((args) => args[2])).toEqual(reverse ? [first, null] : [null, first])
    expect(comparisonApi.diff).toHaveBeenCalledOnce()
  },
)

it('skips binaries, retries cancelled attribution, virtualizes long files and releases pending reads on close', async () => {
  const blame = vi
    .spyOn(api, 'gitGraphBlame')
    .mockRejectedValueOnce({ code: 'git.readCancelled' })
    .mockResolvedValueOnce({ ...blamePage, lines: Array(3000).fill('example'), truncated: true })
    .mockImplementationOnce(() => new Promise(() => {}))
  vi.mocked(comparisonApi.diff).mockResolvedValueOnce({ patch: '', binary: true, truncated: false })
  await mount()
  expect(button(t('diff.view'))).toBeUndefined()
  expect(blame).not.toHaveBeenCalled()
  await click(button(t('git.refreshTip')))
  await chooseDiff(t('diff.blame'))
  expect(host.textContent).toContain(t('error.git.readCancelled'))
  await click(button(t('common.retry')))
  expect(host.querySelectorAll('.diff-selectable').length).toBeGreaterThan(0)
  expect(host.querySelectorAll('.diff-selectable').length).toBeLessThan(80)
  expect(host.textContent).toContain(t('diff.truncated'))
  await click(blameSides()[0])
  await act(async () => renderer.render(null))
  expect(api.gitCancelRead).toHaveBeenCalledWith(blame.mock.calls[2][1])
})
