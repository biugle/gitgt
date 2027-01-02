import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { t } from '../git/i18n'
import { budget } from '../git/lib/memoryBudget'
import { useSettings } from '../git/store/settings'
import { Diff, History } from './History'
import { Scope } from './shared'
import type { Changes, Query, Results } from './model'
import { clearWindowNotices, currentNotice } from '../../shared/notice'

const read = vi.hoisted(() =>
  vi.fn<(op: keyof Results, query: Query, signal?: AbortSignal) => Promise<unknown>>(),
)
vi.mock('./api', () => ({ hosted: read, hostedError: String }))

const historyContext = () => ({
  account: { provider: 'github' as const, host: 'github.com', login: 'me' },
  repo: { id: '1', path: 'me/test' },
  info: {
    id: '1',
    path: 'me/test',
    writable: true,
    defaultBranch: 'main',
    web: '',
    ssh: '',
    https: '',
  },
  history: vi.fn(),
  edit: vi.fn(),
  done: vi.fn(),
  open: vi.fn(),
  archive: vi.fn(),
  exporting: false,
  denied: vi.fn(),
  version: 0,
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  clearWindowNotices()
  read.mockReset()
})

it('locks only filters and shares the visible tag identities across rows, selection and search', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const sha = 'a'.repeat(40)
  const other = 'b'.repeat(40)
  const first = { sha, parents: [other], author: 'dev', date: '2025-10-02', title: 'New' }
  const context = historyContext()
  read.mockImplementation(async (op, params) => {
    if (op === 'history')
      return {
        items: [first, { ...first, sha: other, parents: [], title: 'Earlier' }],
        more: false,
      }
    if (op === 'tags')
      return {
        items: [
          { name: 'v1', sha },
          { name: 'ignored', sha: sha.slice(0, 8) },
          ...(params.page === 2 ? [{ name: 'v2', sha: other }] : []),
        ],
        more: params.page === 1,
      }
    return { files: [], truncated: false }
  })
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  const click = (label: string) => act(async () => button(label).click())
  const tagCalls = () => read.mock.calls.filter(([op]) => op === 'tags')
  const match = (label: string) =>
    host.querySelector(`[data-ref-kind="remote-tag"][title="${label}"]`)
  try {
    await act(async () =>
      root.render(
        <Scope.Provider value={context}>
          <History branch={{ name: 'main', sha }} />
        </Scope.Provider>,
      ),
    )
    const query = host.querySelector<HTMLInputElement>('input[type=search]')!
    const tags = host.querySelector<HTMLInputElement>('input[type=checkbox]')!
    const toggle = () => act(async () => tags.click())
    const table = host.querySelector('.host-table')!.parentElement!
    table.scrollTop = 20
    await click(t('git.graph.top'))
    expect(table.scrollTop).toBe(0)
    expect(tagCalls()).toHaveLength(0)
    await toggle()
    expect(tagCalls().map(([, params]) => params.page)).toEqual([1, 2])
    expect(match('v1')).toBeTruthy()
    expect(match('v2')).toBeTruthy()
    expect(match('ignored')).toBeNull()
    expect(host.querySelector('[data-graph-label-kind=remote-tag]')?.textContent).toBe('v1')
    const setQuery = async (text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(query, text)
        query.dispatchEvent(new Event('input', { bubbles: true }))
      })
    await setQuery('v2')
    expect(host.querySelectorAll('button.host-column')).toHaveLength(1)
    expect(match('v1')).toBeNull()
    read.mockResolvedValueOnce({ items: [{ name: 'main', sha }], more: false })
    const picker = button(t('git.graph.references'))
    await click(t('git.graph.references'))
    expect(picker.getAttribute('aria-expanded')).toBe('true')
    await click(t('git.graph.lockFilters'))
    expect(picker.getAttribute('aria-expanded')).toBe('false')
    expect([tags.disabled, query.disabled, button(t('git.graph.references')).disabled]).toEqual([
      true,
      true,
      true,
    ])
    await click(t('git.graph.locateCurrent'))
    expect(currentNotice()?.message).toBe(t('git.graph.unlockHint'))
    expect(query.value).toBe('v2')
    await click(t('git.graph.unlockFilters'))
    expect(picker.getAttribute('aria-expanded')).toBe('false')
    expect(read.mock.calls.filter(([op]) => op === 'branches')).toHaveLength(1)
    await click(t('git.graph.locateCurrent'))
    expect(query.value).toBe('')
    expect(match('v1')?.closest('button')?.getAttribute('aria-pressed')).toBe('true')
    expect(read.mock.calls.filter(([op]) => op === 'history')).toHaveLength(1)
    await toggle()
    expect(match('v1')).toBeNull()
    let resolve!: (value: unknown) => void
    read.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    await toggle()
    await toggle()
    expect(tagCalls().at(-1)![2]?.aborted).toBe(true)
    await act(async () => resolve({ items: [{ name: 'v3', sha }], more: true }))
    expect(match('v3')).toBeNull()
    expect(tagCalls()).toHaveLength(3)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

it.each(['history', 'compare'])(
  'keeps remote %s controls with their panes and never shows an obsolete patch',
  async (view) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = (revision: string, changes?: Changes) =>
      act(async () =>
        root.render(
          <Diff revision={revision} changes={changes} fallback="pending">
            {view === 'history' && revision}
          </Diff>,
        ),
      )
    const choose = async (label: string, value: string) => {
      const picker = [...host.querySelectorAll('button')].find(
        (button) => button.getAttribute('aria-label') === label,
      )
      await act(async () => picker!.click())
      const option = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
        (button) => button.textContent === value,
      )
      await act(async () => option!.click())
    }
    try {
      const patch = '@@ -1 +1 @@\n-old\n+new\n'
      await render('first', {
        files: [
          { path: 'src/a.ts', status: 'M', patch },
          { path: 'src/b.ts', oldPath: 'src/old.ts', status: 'R', patch },
        ],
        truncated: true,
      })
      const header = () =>
        host.querySelector('[data-file-preview-title]')!.closest('[data-preview-heading]')!
          .parentElement!
      expect(header().textContent).toContain(t('diff.unified'))
      expect(host.textContent).toContain(t('diff.truncated'))
      await choose(t('git.graph.fileView'), t('git.graph.fileTree'))
      await choose(t('diff.view'), t('diff.split'))
      const rows = host.querySelectorAll<HTMLButtonElement>('[role=treeitem]')
      await act(async () => rows[2].click())
      expect(header().textContent).toContain('src/old.ts → src/b.ts')
      expect(host.querySelectorAll('[data-diff-pane]')).toHaveLength(2)
      await choose(t('git.graph.fileView'), t('文件分组视图'))
      expect(host.querySelectorAll('.git-file-row[aria-expanded=true]')).toHaveLength(2)
      expect(header().textContent).toContain('src/old.ts → src/b.ts')
      expect(host.querySelectorAll('[data-diff-pane]')).toHaveLength(2)
      const previous = useSettings.getState().gitSyntaxHighlight
      try {
        await act(async () =>
          useSettings.setState({ gitSyntaxHighlight: true, builtinTextEditor: true }),
        )
        const stack = () =>
          header().querySelector<HTMLButtonElement>(`[aria-label="${t('切换为上下排列')}"]`)
        await act(async () => stack()!.click())
        expect(header().querySelector(`[aria-label="${t('切换为左右排列')}"]`)).not.toBeNull()
        await choose(t('diff.view'), t('词级差异'))
        expect(stack()).toBeNull()
        expect(host.querySelector('[data-diff-pane="word"] .diff-edited-new')?.textContent).toBe(
          'new',
        )
        await choose(t('diff.view'), t('流式对比'))
        expect(host.querySelector('.git-flow-ribbons path')).not.toBeNull()
        const syntax = () =>
          header().querySelector<HTMLButtonElement>(`[aria-label="${t('语法高亮')}"]`)!
        const format = host.querySelector('[data-preview-encoding]')!
        expect(format.textContent).toContain(t('编码未知'))
        expect(format.lastElementChild).toBe(syntax())
        expect(format.parentElement!.nextElementSibling?.getAttribute('aria-label')).toBe(
          t('忽略空白差异'),
        )
        await act(async () => syntax().click())
        expect(syntax().getAttribute('aria-pressed')).toBe('true')
        await choose(t('diff.view'), t('diff.split'))
        expect(stack()).not.toBeNull()
        expect(syntax().getAttribute('aria-pressed')).toBe('false')
      } finally {
        await act(async () =>
          useSettings.setState({ gitSyntaxHighlight: previous, builtinTextEditor: false }),
        )
      }
      await render('second')
      expect(host.textContent).toContain('pending')
      expect(host.textContent).not.toContain('src/b.ts')
      expect(host.querySelector('[data-diff-pane]')).toBeNull()
      await render('second', { files: [{ path: 'next.ts', status: 'M', patch }], truncated: false })
      expect(header().textContent).toContain('next.ts')
      expect(host.querySelector('[role=tree]')).not.toBeNull()
      expect(host.querySelectorAll('.git-file-row[aria-expanded=true]')).toHaveLength(1)
      expect(
        host.querySelector(`button[aria-label="${t('git.graph.fileView')}"]`)?.textContent,
      ).toBe(t('文件分组视图'))
      expect(host.querySelectorAll('[data-diff-pane]')).toHaveLength(2)
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  },
)

it.each([false, true])(
  'anchors density changes and locates evicted tips within the same history (all=%s)',
  async (all) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    vi.spyOn(budget, 'gitGraphPage').mockReturnValue(50)
    vi.spyOn(budget, 'gitGraphPages').mockReturnValue(1)
    const originalDensity = useSettings.getState().graphDensity
    useSettings.setState({ graphDensity: 'default' })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const sha = (i: number) => i.toString(16).padStart(40, '0')
    const tip = all ? 51 : 1
    const page = (start: number) => ({
      items: Array.from({ length: 50 }, (_, i) => ({
        sha: sha(start + i),
        parents: [sha(start + i + 1)],
        author: 'dev',
        date: '2025-10-02',
        title: start + i === tip ? 'Branch tip' : 'Older ' + (start + i),
      })),
      more: true,
    })
    read.mockImplementation(async (op, q) => {
      if (op === 'branches')
        return {
          items: [{ sha: sha(q.page === 1 ? 1 : 51), name: q.page === 1 ? 'a' : 'main' }],
          more: q.page === 1,
        }
      if (op === 'history') return page(all ? parseInt(q.ref!, 16) : 1 + 50 * ((q.page ?? 1) - 1))
      return { files: [], truncated: false }
    })
    const click = (label: string) =>
      act(async () =>
        host.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]')!.click(),
      )
    const more = () =>
      act(async () =>
        [...host.querySelectorAll('button')]
          .find((b) => b.textContent === t('git.graph.more'))!
          .click(),
      )
    const history = () => read.mock.calls.filter(([op]) => op === 'history')
    try {
      await act(async () =>
        root.render(
          <Scope.Provider value={historyContext()}>
            <History branch={{ name: all ? '' : 'main', sha: '', all }} />
          </Scope.Provider>,
        ),
      )
      const table = host.querySelector('.host-table')!.parentElement!
      Object.defineProperties(table, {
        clientHeight: { value: 200 },
        scrollHeight: { value: 2000 },
      })
      const scroll = async (top: number) =>
        act(async () => {
          table.scrollTop = top
          table.dispatchEvent(new Event('scroll'))
        })
      if (all) await more()
      for (const [old, newHeight, density] of [
        [28, 22, 'compact'],
        [22, 36, 'comfortable'],
        [36, 28, 'default'],
      ] as const) {
        await scroll(17 * old + 5)
        await act(async () => useSettings.setState({ graphDensity: density }))
        expect(table.scrollTop).toBe(17 * newHeight + 5)
      }
      expect(history()).toHaveLength(all ? 2 : 1)
      if (all) await click(t('git.graph.newest'))
      await more()
      const input = host.querySelector<HTMLInputElement>('input[type=search]')!
      const filter = (text: string) =>
        act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
            input,
            text,
          )
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
      await filter('Older')
      const locate = () => click(t(all ? 'git.graph.locateHead' : 'git.graph.locateCurrent'))
      await click(t('git.graph.lockFilters'))
      await locate()
      expect(currentNotice()?.message).toBe(t('git.graph.unlockHint'))
      expect(input.value).toBe('Older')
      expect(host.querySelector('.host-column[aria-pressed=true]')?.textContent).toContain('Older')
      await click(t('git.graph.unlockFilters'))
      const reads = history().length
      await locate()
      expect(input.value).toBe('')
      expect(history()).toHaveLength(reads + 1)
      expect(history().at(-1)?.[1]).toMatchObject({ ref: sha(tip), page: 1 })
      expect(host.querySelector('.host-column[aria-pressed=true]')?.textContent).toContain(
        'Branch tip',
      )
      expect(table.scrollTop).toBe(all ? 50 * 28 - 100 : 0)
      if (all) expect(read.mock.calls.filter(([op]) => op === 'branches')).toHaveLength(2)
      await more()
      await scroll(0)
      expect(host.querySelector('.host-column[aria-pressed=true]')?.textContent).toContain('Older')
      let finish!: (value: unknown) => void
      read.mockImplementationOnce(
        () =>
          new Promise((done) => {
            finish = done
          }),
      )
      await locate()
      await filter('Older')
      await act(async () => finish(page(tip)))
      expect(input.value).toBe('Older')
      expect(host.querySelector('.host-column[aria-pressed=true]')?.textContent).toContain('Older')
    } finally {
      await act(async () => root.unmount())
      useSettings.setState({ graphDensity: originalDensity })
      host.remove()
    }
  },
)
