import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GitPatchPreview } from './GitPatchPreview'
import { GitRefBadges, fitGitBranchLabels } from './GitRefBadges'
import { copyText } from '../lib/clipboard'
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
it.each([false, true])(
  'uses each hunk action for its own selection in both layouts (split=%s)',
  async (split) => {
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
            onSelection={selected}
            hunkActions={{ staged, disabled: false, apply }}
          />,
        ),
      )
      const pane = host.querySelector(split ? '[data-diff-pane="new"]' : '[data-diff-pane]')!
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
