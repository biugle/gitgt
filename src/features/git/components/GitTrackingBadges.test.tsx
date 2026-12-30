import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { applyLocale, awaitCatalog, currentLocale, t } from '../i18n'
import { api } from '../lib/ipc'
import { GitCommitRangeMenu } from './GitTrackingBadges'

type Read = ComponentProps<typeof GitCommitRangeMenu>['read']
const locale = currentLocale()
let anchor: HTMLButtonElement, renderer: Root
const page = (total: number, offset: number) => ({
  commits: Array.from({ length: Math.min(50, total - offset) }, (_, i) => ({
    sha: (offset + i + 1).toString(16).padStart(40, '0'),
    subject: `Change ${offset + i + 1}`,
    author: 'Test',
    time: 0,
  })),
  hasMore: offset + 50 < total,
  snapshot: 'pair',
})
const reader = (total: number) => vi.fn<Read>(async (_, offset) => page(total, offset))
const mount = (read: Read, total?: number) =>
  act(async () =>
    renderer.render(
      <GitCommitRangeMenu
        anchor={anchor}
        root="/repo"
        focus
        read={read}
        total={total}
        names={() => ['topic', 'origin/main']}
        onClose={() => {}}
      />,
    ),
  )
const menu = () => document.querySelector<HTMLElement>('[data-context-menu]')!
const rows = () => [...menu().querySelectorAll<HTMLButtonElement>('[data-menu-index]')]
const control = (label: string) =>
  menu().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const list = () => menu().querySelector<HTMLElement>('.overflow-y-auto')!
const click = (node: HTMLButtonElement) => act(async () => node.click())

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  anchor = document.createElement('button')
  document.body.append(anchor)
  renderer = createRoot(document.createElement('div'))
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  anchor.remove()
  if (currentLocale() !== locale) applyLocale(locale)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([51, 100, 12_345, 10_000_050])(
  'keeps one page and a fixed localized toolbar for %i unique commits',
  async (total) => {
    await awaitCatalog('fr')
    applyLocale('fr')
    const read = reader(total)
    await mount(read, total)
    const { format } = new Intl.NumberFormat('fr')
    const last = Math.floor((total - 1) / 50) * 50
    const check = (offset: number) => {
      expect(menu().getAttribute('aria-label')).toBe(
        t('git.tracking.exclusive', { source: 'topic', target: 'origin/main' }),
      )
      expect(menu().querySelector('[role="status"]')?.textContent).toBe(
        `${format(offset + 1)}–${format(Math.min(offset + 50, total))} / ${format(total)}`,
      )
      expect(rows()).toHaveLength(Math.min(50, total - offset))
      expect(rows()[0].textContent).toContain(`Change ${offset + 1}`)
      expect(document.activeElement).toBe(rows()[0])
      expect(list().scrollTop).toBe(0)
      expect(control(t('第一页')).disabled).toBe(offset === 0)
      expect(control(t('git.graph.previousPage')).disabled).toBe(offset === 0)
      expect(control(t('最后一页')).disabled).toBe(offset === last)
      expect(control(t('git.tracking.next')).disabled).toBe(offset === last)
      list().scrollTop = 500
    }
    check(0)
    expect(list().contains(control(t('git.tracking.next')))).toBe(false)
    await click(control(t('最后一页')))
    check(last)
    await click(control(t('git.graph.previousPage')))
    check(last - 50)
    await click(control(t('git.tracking.next')))
    check(last)
    await click(control(t('第一页')))
    check(0)
    expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, last, last - 50, last, 0])
  },
)

it('disables an unreachable last page but allows ordinary navigation', async () => {
  const total = 10_000_051
  const read = reader(total)
  await mount(read, total)
  expect(control(t('最后一页')).disabled).toBe(true)
  await click(control(t('最后一页')))
  await click(control(t('git.tracking.next')))
  expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, 50])
})

it('retries the requested offset and cancels an abandoned read without retaining old rows', async () => {
  const read = reader(123)
  await mount(read, 123)
  read.mockRejectedValueOnce('read failed')
  await click(control(t('最后一页')))
  expect(rows()).toHaveLength(1)
  expect(rows()[0].textContent).toContain(t('common.retry'))
  await click(rows()[0])
  expect(read.mock.calls.slice(1).map(([, offset, snapshot]) => [offset, snapshot])).toEqual([
    [100, 'pair'],
    [100, 'pair'],
  ])
  expect(rows()[0].textContent).toContain('Change 101')
  let finish!: (value: ReturnType<typeof page>) => void
  read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await click(control(t('第一页')))
  expect(menu().textContent).not.toContain('Change 101')
  expect(control(t('最后一页')).disabled).toBe(true)
  await act(async () => renderer.render(null))
  expect(api.gitCancelRead).toHaveBeenCalledWith(read.mock.calls.at(-1)![0])
  await act(async () => finish(page(123, 0)))
  expect(menu()).toBeNull()
})

it('keeps a single page compact and retains the original tracking menu without totals', async () => {
  await mount(reader(50), 50)
  expect(rows()).toHaveLength(50)
  expect(control(t('git.tracking.next'))).toBeNull()
  const read = reader(51)
  await mount(read)
  expect(control(t('git.tracking.next'))).toBeNull()
  expect(rows().at(-1)!.textContent).toBe(t('git.tracking.next'))
  await click(rows().at(-1)!)
  expect(read).toHaveBeenLastCalledWith(expect.any(String), 50, 'pair')
  expect(rows()[0].textContent).toBe(t('git.graph.previous'))
})
