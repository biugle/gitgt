import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GitPatchPreview } from './GitPatchPreview'
import { GitRefBadges, fitGitBranchLabels } from './GitRefBadges'
import { copyText } from '../lib/clipboard'
import { useSettings } from '../store/settings'
import type { SyntaxResult } from '../lib/syntax'
vi.mock('../lib/clipboard', () => ({ copyText: vi.fn() }))
let host: HTMLDivElement, renderer: Root
const patch = '@@ -1,2 +1,2 @@\n-before value\n+after value\n context\n'
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900)
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  window.getSelection()?.removeAllRanges()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const row = () =>
  host
    .querySelector<HTMLElement>('[data-diff-text][data-diff-side="new"]')!
    .closest<HTMLElement>('[role="row"]')!
it('selects a clicked row without selecting text and ignores a drag selection gesture', async () => {
  const selected = vi.fn()
  await act(async () => renderer.render(<GitPatchPreview patch={patch} onSelection={selected} />))
  await act(async () => {
    row().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10 }))
    row().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }))
  })
  expect(row().getAttribute('aria-selected')).toBe('true')
  expect(window.getSelection()?.isCollapsed).toBe(true)
  await act(async () =>
    renderer.render(<GitPatchPreview patch={patch + ' context two\n'} onSelection={selected} />),
  )
  await act(async () => {
    row().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10 }))
    row().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 10 }))
  })
  expect(row().getAttribute('aria-selected')).toBe('false')
})
it('copies only dragged content through keyboard and context menu, preserving diff tones', async () => {
  await act(async () => renderer.render(<GitPatchPreview patch={patch} />))
  const text = host.querySelector<HTMLElement>('[data-diff-side="new"]')!.firstChild!,
    range = document.createRange()
  range.setStart(text, 0)
  range.setEnd(text, 5)
  window.getSelection()!.addRange(range)
  const write = vi.fn(),
    event = new Event('copy', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { setData: write } })
  host.querySelector('.diff-selectable')!.dispatchEvent(event)
  expect(write).toHaveBeenCalledWith('text/plain', 'after')
  await act(async () =>
    row().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 60 })),
  )
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[data-context-menu] button')!.click(),
  )
  expect(copyText).toHaveBeenCalledWith('after')
  window.getSelection()?.removeAllRanges()
  await act(async () => row().click())
  expect(host.querySelector('.diff-row-selected.text-success')).not.toBeNull()
  expect(host.querySelector('.diff-row-selected.text-danger')).not.toBeNull()
})
it('keeps split horizontal positions independent while synchronizing vertical scrolling', async () => {
  await act(async () => renderer.render(<GitPatchPreview patch={patch} split />))
  const old = host.querySelector<HTMLDivElement>('[data-diff-pane="old"]')!,
    next = host.querySelector<HTMLDivElement>('[data-diff-pane="new"]')!
  old.scrollTop = 20
  old.scrollLeft = 50
  await act(async () => old.dispatchEvent(new Event('scroll', { bubbles: true })))
  expect(next.scrollTop).toBe(20)
  expect(next.scrollLeft).toBe(0)
})
it.each([false, true])(
  'draws one missing-side guide per added or deleted run (stacked %s)',
  async (stacked) => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
    // Changed blank lines are real content. Separate adjacent hunks and leave paired replacements alone.
    const source = [
      '@@ -1,5 +1,6 @@',
      '+',
      '+inserted',
      ' keep',
      '-before',
      '+after',
      '-removed',
      '-',
      '+replacement',
      ' trailing',
      '@@ -12,0 +12,1 @@',
      '+new hunk',
      '@@ -20,1 +20,0 @@',
      '-old hunk',
    ].join('\n')
    const pane = (side: string) => host.querySelector<HTMLElement>(`[data-diff-pane="${side}"]`)!
    const changes = (side: string) =>
      [...pane(side).querySelectorAll<HTMLElement>('.git-diff-guide')].map(
        (line) => line.dataset.change,
      )
    await act(async () =>
      renderer.render(<GitPatchPreview patch={source} split stacked={stacked} />),
    )
    expect(changes('old')).toEqual(['add', 'add'])
    expect(changes('new')).toEqual(['delete', 'delete'])
    const realText = [...host.querySelectorAll('[data-diff-text]')].map((node) => node.textContent)
    for (const guide of host.querySelectorAll('.git-diff-guide')) {
      expect(guide.textContent).toBe('')
      expect(guide.closest('[aria-hidden="true"]')).not.toBeNull()
      expect(guide.closest('[role="row"]')).toBeNull()
    }
    for (const word of [false, true]) {
      await act(async () => renderer.render(<GitPatchPreview patch={source} word={word} />))
      expect(host.querySelector('.git-diff-guide')).toBeNull()
    }
    await act(async () =>
      renderer.render(<GitPatchPreview patch={source} split stacked={!stacked} />),
    )
    expect([...host.querySelectorAll('[data-diff-text]')].map((node) => node.textContent)).toEqual(
      realText,
    )
  },
)

it.each(['add', 'delete'] as const)(
  'keeps a single guide visible deep inside a pure %s block',
  async (change) => {
    const height = 180
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height)
    const adding = change === 'add'
    const source =
      (adding ? '@@ -0,0 +1,500 @@' : '@@ -1,500 +0,0 @@') +
      '\n' +
      (adding ? '+line\n' : '-line\n').repeat(500)
    await act(async () => renderer.render(<GitPatchPreview patch={source} split small={false} />))
    const side = adding ? 'old' : 'new'
    const emptyPane = host.querySelector<HTMLElement>(`[data-diff-pane="${side}"]`)!
    for (const top of [0, 2024, 2027, 6000]) {
      emptyPane.scrollTop = top
      await act(async () => emptyPane.dispatchEvent(new Event('scroll', { bubbles: true })))
      const guides = emptyPane.querySelectorAll<HTMLElement>('.git-diff-guide')
      expect(guides).toHaveLength(1)
      expect(guides[0].dataset.change).toBe(change)
      const y = parseFloat(guides[0].style.top) - top
      expect(y).toBeGreaterThanOrEqual(height / 2)
      expect(y).toBeLessThan(height)
      expect(host.querySelectorAll('[role="row"]').length).toBeLessThan(100)
    }
  },
)

it('remeasures sticky headers and visible rows after rotating a split without losing selection or scroll', async () => {
  const selected = vi.fn()
  const source = patch + ' more\n'.repeat(120)
  const render = (stacked: boolean) =>
    act(async () =>
      renderer.render(
        <GitPatchPreview patch={source} split stacked={stacked} onSelection={selected} />,
      ),
    )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!this.dataset.diffPane || this.parentElement?.classList.contains('flex-col')) return 900
    return this.dataset.diffPane === 'old' ? 449 : 450
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    const height = this.parentElement?.classList.contains('flex-col') ? 300 : 600
    return this.dataset.diffPane === 'new' ? height - 12 : height
  })
  await render(false)
  const [before, after] = host.querySelectorAll<HTMLDivElement>('[data-diff-pane]')
  const width = (pane: HTMLDivElement) =>
    pane.querySelector<HTMLElement>('[data-diff-header]')!.style.width
  const visible = () => after.querySelectorAll('[data-diff-text]').length
  const initialRows = visible()
  expect([before.dataset.diffPane, after.dataset.diffPane]).toEqual(['old', 'new'])
  expect([width(before), width(after)]).toEqual(['449px', '450px'])
  await act(async () => row().click())
  before.scrollTop = 30
  before.scrollLeft = 54
  await act(async () => before.dispatchEvent(new Event('scroll')))
  await render(true)
  expect(before.parentElement?.classList.contains('flex-col')).toBe(true)
  expect([width(before), width(after)]).toEqual(['900px', '900px'])
  expect(visible()).toBeLessThan(initialRows)
  expect(row().getAttribute('aria-selected')).toBe('true')
  expect(after.scrollTop).toBe(30)
  after.scrollTop = 87
  after.scrollLeft = 21
  await act(async () => after.dispatchEvent(new Event('scroll')))
  expect(before.scrollTop).toBe(87)
  expect(before.scrollLeft).toBe(54)
  await render(false)
  expect([width(before), width(after)]).toEqual(['449px', '450px'])
  expect(row().getAttribute('aria-selected')).toBe('true')
  expect(selected).toHaveBeenLastCalledWith([{ oldLine: 1, newLine: 1 }])
})
it.each([false, true])(
  'filters remote whitespace on demand without re-filtering native patches (split=%s)',
  async (split) => {
    const whitespace = '@@ -1 +1 @@\n- a b\n+a\tb\n'
    const showAll = vi.fn()
    const actions = { staged: false, disabled: false, apply: vi.fn() }
    const render = (patch: string, ignoreWhitespace: boolean) =>
      act(async () =>
        renderer.render(
          <GitPatchPreview
            patch={patch}
            split={split}
            ignoreWhitespace={ignoreWhitespace}
            onShowWhitespace={showAll}
            hunkActions={actions}
          />,
        ),
      )
    await render(whitespace, false)
    expect(host.querySelector('[data-diff-header]')).not.toBeNull()
    await act(async () => row().click())
    await render(whitespace, true)
    expect(host.querySelector('[data-diff-pane]')).toBeNull()
    await act(async () => host.querySelector<HTMLButtonElement>('[role="status"] button')!.click())
    expect(showAll).toHaveBeenCalledOnce()
    await render(whitespace, false)
    expect(row().getAttribute('aria-selected')).toBe('false')
    await render(whitespace + '@@ -7 +7 @@\n-old\n+new\n', true)
    expect(host.querySelectorAll('[data-diff-header]')).toHaveLength(split ? 2 : 1)
    expect(host.querySelector('[data-diff-header] button')).toBeNull()
    expect(host.querySelector('[data-diff-side="old"]')?.textContent).toBe('old')
    expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe('new')
  },
)
it.each(['unified', 'word', 'split', 'stacked', 'flow'])(
  'uses each hunk action for its own selection in %s',
  async (layout) => {
    const split = layout === 'split' || layout === 'stacked' || layout === 'flow'
    const apply = vi.fn(),
      selected = vi.fn()
    const completePatch = patch + '@@ -9 +9 @@\n-old nine\n+new nine\n'
    for (const staged of [false, true]) {
      await act(async () =>
        renderer.render(
          <GitPatchPreview
            key={String(staged)}
            patch={completePatch}
            split={split}
            flow={layout === 'flow'}
            stacked={layout === 'stacked'}
            word={layout === 'word'}
            onSelection={selected}
            hunkActions={{ staged, disabled: false, apply }}
          />,
        ),
      )
      const pane = host.querySelector(
        layout === 'flow'
          ? '[data-flow-side="new"]'
          : split
            ? '[data-diff-pane="new"]'
            : '[data-diff-pane]',
      )!
      const headers = pane.querySelectorAll<HTMLElement>('[data-diff-header]')
      const changed = [...pane.querySelectorAll<HTMLElement>('[data-diff-side="new"]')]
        .filter((node) => ['after value', 'new nine'].includes(node.textContent ?? ''))
        .map((node) => node.closest<HTMLElement>('[role="row"]')!)
      const action = staged ? 'unstage' : 'stage'
      const primary = (header: HTMLElement) => header.querySelector<HTMLButtonElement>('button')!
      expect(headers).toHaveLength(2)
      expect(primary(headers[0]).classList).toContain('text-fg-emphasis')
      expect(primary(headers[0]).textContent?.toLowerCase()).toContain('hunk')
      await act(async () => primary(headers[1]).click())
      expect(apply).toHaveBeenLastCalledWith(action, [{ oldLine: 9, newLine: 9 }])
      await act(async () => changed[0].click())
      await act(async () => headers[1].click())
      expect(changed[0].getAttribute('aria-selected')).toBe('true')
      expect(primary(headers[0]).textContent?.toLowerCase()).toContain('lines')
      expect(primary(headers[1]).textContent?.toLowerCase()).toContain('hunk')
      await act(async () => primary(headers[0]).click())
      expect(apply).toHaveBeenLastCalledWith(action, [{ oldLine: 1, newLine: 1 }])
      for (const modifier of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }]) {
        await act(async () => changed[0].click())
        await act(async () =>
          changed[1].dispatchEvent(new MouseEvent('click', { bubbles: true, ...modifier })),
        )
        expect(changed[0].getAttribute('aria-selected')).toBe('false')
        expect(changed[1].getAttribute('aria-selected')).toBe('true')
        expect(primary(headers[0]).textContent?.toLowerCase()).toContain('hunk')
        expect(primary(headers[1]).textContent?.toLowerCase()).toContain('lines')
        await act(async () => primary(headers[1]).click())
        expect(apply).toHaveBeenLastCalledWith(action, [{ oldLine: 9, newLine: 9 }])
      }
      if (!staged) {
        await act(async () => headers[1].querySelectorAll<HTMLButtonElement>('button')[1].click())
        expect(apply).toHaveBeenLastCalledWith('discard', [{ oldLine: 9, newLine: 9 }])
      }
    }
  },
)
it('marks only changed words and keeps original source text and row actions across layout changes', async () => {
  const selected = vi.fn()
  const before = 'const primaryColor = light.red + 1;'
  const after = 'const secondaryColor = light.blue + 2;'
  const patch = `@@ -1,2 +1,2 @@\n-${before}\n+${after}\n context\n`
  const render = (word: boolean) =>
    act(async () =>
      renderer.render(<GitPatchPreview patch={patch} word={word} onSelection={selected} />),
    )
  await render(true)
  const marks = (side: string) => [...host.querySelectorAll(`.diff-edited-${side}`)]
  expect(host.querySelectorAll('[data-diff-pane="word"]')).toHaveLength(1)
  expect(marks('old').map((n) => n.textContent)).toEqual(['primaryColor', 'red', '1'])
  expect(marks('new').map((n) => n.textContent)).toEqual(['secondaryColor', 'blue', '2'])
  for (const side of ['new', 'old']) {
    await act(async () => (marks(side)[1] as HTMLElement).click())
    expect(selected).toHaveBeenLastCalledWith([{ oldLine: 1, newLine: 1 }])
    const write = vi.fn()
    const event = new Event('copy', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { setData: write } })
    marks(side)[1].dispatchEvent(event)
    expect(write).toHaveBeenCalledWith('text/plain', side === 'old' ? before : after)
  }
  await render(false)
  expect(marks('new')).toHaveLength(0)
  expect(marks('old')).toHaveLength(0)
  expect(row().getAttribute('aria-selected')).toBe('true')
  expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe(after)
})

it('preserves source when one Prism token spans several word edits and one edit crosses several tokens', async () => {
  const before = '"red and fast" +1'
  const after = '"blue and slow" -2'
  const patch = `@@ -1 +1 @@\n-${before}\n+${after}\n`
  class WordWorker {
    onmessage?: (event: { data: SyntaxResult }) => void
    terminate = vi.fn()
    postMessage() {
      this.onmessage?.({
        data: {
          old: [
            [],
            [
              [0, 14, 'string'],
              [15, 16, 'operator'],
              [16, 17, 'number'],
            ],
          ],
          new: [
            [],
            [
              [0, 15, 'string'],
              [16, 17, 'operator'],
              [17, 18, 'number'],
            ],
          ],
        },
      })
    }
  }
  vi.useFakeTimers()
  vi.stubGlobal('Worker', WordWorker)
  const previous = useSettings.getState().gitSyntaxHighlight
  try {
    useSettings.setState({ gitSyntaxHighlight: true })
    await act(async () =>
      renderer.render(<GitPatchPreview patch={patch} word highlightPath="a.ts" />),
    )
    await act(async () => {
      vi.advanceTimersByTime(100)
    })
    for (const side of ['old', 'new']) {
      const cell = host.querySelector(`[data-diff-side="${side}"]`)!
      const expected = side === 'old' ? before : after
      expect(cell.textContent).toBe(expected)
      expect(
        [...cell.querySelectorAll('.syntax-string')].map((node) => node.textContent).join(''),
      ).toBe(expected.slice(0, -3))
      expect(
        [...cell.querySelectorAll(`.diff-edited-${side}`)].map((node) => node.textContent),
      ).toEqual(side === 'old' ? ['red', 'fast', '+', '1'] : ['blue', 'slow', '-', '2'])
      expect(cell.querySelector(`.syntax-number.diff-edited-${side}`)?.textContent).toBe(
        expected.at(-1),
      )
    }
  } finally {
    await act(async () => useSettings.setState({ gitSyntaxHighlight: previous }))
    vi.useRealTimers()
  }
})

it('draws compact change ribbons, copying source text and selecting only edits in the chosen column', async () => {
  const selected = vi.fn()
  const patch = '@@ -1,5 +1,6 @@\n begin\n-abc\n+axc\n+extra\n+extra2\n next\n-old\n end\n'
  await act(async () =>
    renderer.render(<GitPatchPreview patch={patch} flow onSelection={selected} />),
  )
  const cells = (side: string) => [
    ...host.querySelectorAll<HTMLElement>(`[data-diff-side="${side}"]`),
  ]
  expect(cells('old').map((node) => node.textContent)).toEqual([
    'begin',
    'abc',
    'next',
    'old',
    'end',
  ])
  expect(cells('new').map((node) => node.textContent)).toEqual([
    'begin',
    'axc',
    'extra',
    'extra2',
    'next',
    'end',
  ])
  const ribbons = [...host.querySelectorAll<SVGPathElement>('svg path[data-change]')]
  expect(ribbons.map((path) => path.dataset.change)).toEqual(['edit', 'add', 'delete'])
  expect(ribbons.every((path) => path.getAttribute('d')?.includes('C'))).toBe(true)
  expect(host.querySelector('.diff-edited-old')?.textContent).toBe('b')
  expect(host.querySelector('.diff-edited-new')?.textContent).toBe('x')
  await act(async () => cells('old')[1].click())
  await act(async () =>
    cells('old')[3].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })),
  )
  expect(selected).toHaveBeenLastCalledWith([
    { oldLine: 2, newLine: 2 },
    { oldLine: 4, newLine: null },
  ])
  const write = vi.fn()
  const event = new Event('copy', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { setData: write } })
  cells('old')[3].dispatchEvent(event)
  expect(write).toHaveBeenCalledWith('text/plain', 'abc\nnext\nold')
})

it('bounds rendered flow rows and ribbons while keeping one-sided content reachable', async () => {
  const patch = '@@ -1,501 +1,1001 @@\n' + ' keep\n+added\n'.repeat(500) + ' finish\n'
  await act(async () => renderer.render(<GitPatchPreview patch={patch} flow />))
  const track = host.querySelector<HTMLElement>('[data-diff-pane="flow"]')!
  expect(track.textContent).not.toContain('finish')
  track.scrollTop = 100000
  await act(async () => track.dispatchEvent(new Event('scroll')))
  for (const side of ['old', 'new']) {
    const column = track.querySelector(`[data-flow-side="${side}"]`)!
    expect(column.textContent).toContain('finish')
    expect(column.querySelectorAll('[role="row"]').length).toBeLessThan(45)
  }
  expect(track.querySelectorAll('path').length).toBeLessThan(40)
})

it('adds a highlighted HEAD only when detached without changing local branch order', async () => {
  const refs = [{ sha: 'a', kind: 'local' as const, name: 'main', ahead: 0, behind: 1 }]
  await act(async () =>
    renderer.render(<GitRefBadges refs={refs} head branch="" onMore={() => {}} />),
  )
  expect(host.querySelector('[title="HEAD"]')?.className).toContain('git-branch-current')
  await act(async () =>
    renderer.render(<GitRefBadges refs={refs} head branch="main" onMore={() => {}} />),
  )
  expect(host.querySelector('[title="HEAD"]')).toBeNull()
  expect(host.querySelector('[title="main"]')?.textContent).toContain('1 behind')
  const behind = host.querySelector('[data-tracking="behind"]')!
  expect(behind.className).toContain('git-tracking-behind')
  expect(behind.querySelector('.git-tracking-arrow')?.textContent).toBe('↓')
})

it('shows ahead and behind together and uses source colors only for multiple remotes', async () => {
  const refs = [
    { sha: 'a', kind: 'local' as const, name: 'main', ahead: 2, behind: 3 },
    { sha: 'a', kind: 'remote' as const, name: 'origin/main', ahead: 0, behind: 0 },
    { sha: 'a', kind: 'remote-tag' as const, name: 'gitlab/v1', ahead: 0, behind: 0 },
  ]
  await act(async () =>
    renderer.render(
      <GitRefBadges
        refs={refs}
        head
        branch="main"
        sources={['origin', 'gitlab']}
        onMore={() => {}}
      />,
    ),
  )
  expect(host.querySelector('[data-tracking="ahead"]')?.textContent).toContain('2 ahead')
  expect(host.querySelector('[data-tracking="behind"]')?.textContent).toContain('3 behind')
  const origin = host.querySelector<HTMLElement>('[title="origin/main"] span')!
  const gitlab = host.querySelector<HTMLElement>('[title="gitlab/v1"] span')!
  expect(origin.style.color).not.toBe(gitlab.style.color)
  await act(async () =>
    renderer.render(
      <GitRefBadges
        refs={[refs[2]]}
        head={false}
        branch=""
        sources={['gitlab']}
        onMore={() => {}}
      />,
    ),
  )
  expect(host.querySelector('[title="gitlab/v1"]')?.textContent).toBe('gitlab/v1')
})

it('keeps branches visible while their compressed labels fit before tag overflow', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
  const names = [
    'main',
    'origin/a-very-long-branch-name-that-must-remain-complete',
    'another-long-local-branch-name-that-must-remain-complete',
  ]
  const refs = [
    ...names.map((name, index) => ({
      sha: 'a',
      kind: index === 1 ? ('remote' as const) : ('local' as const),
      name,
    })),
    ...Array.from({ length: 7 }, (_, index) => ({
      sha: 'a',
      kind: 'tag' as const,
      name: `tag-${index}`,
    })),
  ]
  await act(async () =>
    renderer.render(<GitRefBadges refs={refs} head branch="main" onMore={() => {}} />),
  )
  for (const name of names) expect(host.querySelector(`[title="${name}"]`)).not.toBeNull()
  expect(host.querySelector('.git-ref-badges > span')?.getAttribute('title')).toBe('main')
  expect(host.querySelector(`[title="${names[1]}"]`)?.textContent).toContain('…')
  const more = host.querySelector('button')!
  expect(more.textContent).toBe('+7')
  expect(more.getAttribute('data-tip')).toBe(
    Array.from({ length: 7 }, (_, index) => `tag-${index}`).join('\n'),
  )
})

it('compresses branch names within the available width while protecting short local names', () => {
  const refs = [
    'master',
    'feature/long-branch-name-that-needs-compression',
    'origin/another-long-branch-name',
  ].map((name, index) => ({
    name,
    kind: index === 2 ? ('remote' as const) : ('local' as const),
    sha: 'a',
  }))
  const fitted = fitGitBranchLabels(refs, 85, (text) => [...text].length)
  expect(fitted.width).toBeLessThanOrEqual(85)
  expect(fitted.names[0]).toBe('master')
  expect(fitted.names[1]).toContain('…')
  expect(fitted.names[2]).toContain('…')
  expect(fitted.names).toHaveLength(3)
})

it('keeps the remote HEAD token legible when branch names are compressed', () => {
  const refs = [
    { name: 'main', kind: 'local' as const, sha: 'a' },
    { name: 'origin/HEAD', kind: 'remote' as const, sha: 'a' },
    { name: 'origin/a-long-branch-name', kind: 'remote' as const, sha: 'a' },
  ]
  const fitted = fitGitBranchLabels(refs, 80, (text) => [...text].length)
  expect(fitted.names[0]).toBe('main')
  expect(fitted.names[1]).toBe('origin/HEAD')
  expect(fitted.names[2]).toContain('…')
})
it('retains every dense branch while skipping futile intermediate width measurements', () => {
  const refs = Array.from({ length: 500 }, (_, index) => ({
    name: `origin/feature-long-${index}`,
    kind: 'remote' as const,
    sha: 'a',
  }))
  let measurements = 0
  const fitted = fitGitBranchLabels(refs, 160, (text) => {
    measurements++
    return text.length * 7
  })
  expect(fitted.names).toHaveLength(500)
  expect(fitted.compact).toBe(true)
  expect(fitted.names.every((name) => name.includes('…'))).toBe(true)
  expect(measurements).toBeLessThan(2000)
})

it.each([{}, { split: true }, { split: true, stacked: true }, { flow: true }, { word: true }])(
  'targets the clicked line and side in every layout %j',
  async (layout) => {
    const history = vi.fn()
    await act(async () =>
      renderer.render(
        <GitPatchPreview
          patch={'@@ -7 +12 @@\n-before\n+after\n'}
          {...layout}
          onLineHistory={history}
        />,
      ),
    )
    for (const side of ['old', 'new'] as const) {
      const cell = host.querySelector(`[data-cell-side="${side}"] .diff-line-no`)!
      await act(async () => cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
      await act(async () =>
        document.querySelector<HTMLButtonElement>('[data-context-menu] button')!.click(),
      )
      expect(history).toHaveBeenLastCalledWith(
        side,
        side === 'old' ? 7 : 12,
        side === 'old' ? 'before' : 'after',
      )
    }
  },
)
