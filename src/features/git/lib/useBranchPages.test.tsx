import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { useBranchPages } from './useBranchPages'
import { api, type GitBranchPage } from './ipc'

let host: HTMLDivElement, renderer: Root, state: ReturnType<typeof useBranchPages>
function Harness({ root = '/demo', search = '' }: { root?: string; search?: string }) {
  state = useBranchPages(root, search)
  return null
}
const page = (index: number): GitBranchPage => ({
  head: 'a'.repeat(40),
  current: 'main',
  detached: false,
  remotes: [],
  branches: Array.from({ length: 2 }, (_, at) => ({
    name: `branch-${index * 2 + at}`,
    kind: 'local',
    current: false,
    time: 1,
    sha: `${index}`.repeat(40),
    subject: '',
    upstream: '',
  })),
  hasMore: index < 4,
  nextCursor: `cursor-${index + 1}`,
})
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('loads one page initially, serializes scroll bursts and bounds forward/backward retention', async () => {
  let finish!: (value: GitBranchPage) => void
  const read = vi
    .spyOn(api, 'gitBranchPage')
    .mockImplementation(async (_root, _token, cursor) =>
      page(cursor ? Number(cursor.split('-')[1]) : 0),
    )
  await act(async () => renderer.render(<Harness />))
  expect(read).toHaveBeenCalledOnce()
  expect(state.data?.branches.map((b) => b.name)).toEqual(['branch-0', 'branch-1'])
  read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await act(async () => {
    void state.loadMore()
    void state.loadMore()
    void state.loadMore()
  })
  expect(read).toHaveBeenCalledTimes(2)
  await act(async () => finish(page(1)))
  await act(async () => state.loadMore())
  await act(async () => state.loadMore())
  expect(state.data?.branches.map((b) => b.name)).toEqual([
    'branch-2',
    'branch-3',
    'branch-4',
    'branch-5',
    'branch-6',
    'branch-7',
  ])
  expect(state.removed).toBe(2)
  expect(state.hasPrevious).toBe(true)
  await act(async () => state.loadPrevious())
  expect(read.mock.calls.at(-1)?.slice(2, 6)).toEqual(['', '', false, 'a'.repeat(40)])
  expect(state.data?.branches.map((b) => b.name)).toEqual([
    'branch-0',
    'branch-1',
    'branch-2',
    'branch-3',
    'branch-4',
    'branch-5',
  ])
  expect(state.prepended).toBe(2)
  expect(state.hasPrevious).toBe(false)
  expect(state.data?.branches).toHaveLength(6)
})
it('cancels obsolete repository reads and rejects late results and disposed reads', async () => {
  let old!: (value: GitBranchPage) => void, latest!: (value: GitBranchPage) => void
  const read = vi
    .spyOn(api, 'gitBranchPage')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          old = resolve
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          latest = resolve
        }),
    )
  await act(async () => renderer.render(<Harness root="/first" />))
  const token = read.mock.calls[0][1]
  await act(async () => renderer.render(<Harness root="/second" />))
  expect(api.gitCancelRead).toHaveBeenCalledWith(token)
  await act(async () => latest(page(2)))
  await act(async () => old(page(0)))
  expect(state.data?.branches[0].name).toBe('branch-4')
  read.mockImplementationOnce(() => new Promise(() => {}))
  await act(async () => {
    void state.loadMore()
  })
  const pending = read.mock.calls.at(-1)![1]
  await act(async () => renderer.render(null))
  expect(api.gitCancelRead).toHaveBeenCalledWith(pending)
})
it('debounces search without requesting pages for abandoned queries', async () => {
  vi.useFakeTimers()
  const read = vi.spyOn(api, 'gitBranchPage').mockResolvedValue(page(0))
  await act(async () => renderer.render(<Harness search="release" />))
  await act(async () => vi.advanceTimersByTime(100))
  await act(async () => renderer.render(<Harness search="feature" />))
  await act(async () => vi.advanceTimersByTime(179))
  expect(read).not.toHaveBeenCalled()
  await act(async () => vi.advanceTimersByTime(1))
  expect(read).toHaveBeenCalledOnce()
  expect(read.mock.calls[0][3]).toBe('feature')
})
