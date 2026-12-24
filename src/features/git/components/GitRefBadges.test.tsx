import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitRefBadges } from './GitRefBadges'
import type { GitGraphRef } from '../lib/ipc'
import { graphLanePaletteCssVars } from '../../../theme/graphPalette'
import { gitLaneColor, gitLaneForeground, gitLaneKeys } from '../lib/gitGraphColors'
it('keeps the complete reference priority while using the commit lane hue for branches only', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const host = document.createElement('div')
  document.body.append(host)
  Object.defineProperty(host, 'clientWidth', { value: 1600 })
  const renderer = createRoot(host)
  const refs: GitGraphRef[] = [
    { name: 'origin/v1', kind: 'remote-tag', sha: '' },
    { name: 'origin/feature', kind: 'remote', sha: '' },
    { name: 'release', kind: 'local', sha: '' },
    { name: 'v1', kind: 'tag', sha: '' },
    { name: 'origin/HEAD', kind: 'remote', sha: '' },
    { name: 'main', kind: 'local', sha: '', ahead: 1, behind: 2 },
  ]
  try {
    await act(async () =>
      renderer.render(
        <GitRefBadges
          refs={refs}
          head
          branch="main"
          lane={1}
          laneForeground="#000000"
          sources={['origin']}
          onMore={vi.fn()}
        />,
      ),
    )
    const labels = [...host.querySelectorAll<HTMLElement>('[data-ref-kind]')]
    expect(labels.map((node) => node.title)).toEqual([
      'main',
      'release',
      'origin/HEAD',
      'origin/feature',
      'v1',
      'origin/v1',
    ])
    for (const node of labels.filter(
      (node) => node.dataset.refKind === 'local' || node.dataset.refKind === 'remote',
    ))
      expect(node.style.getPropertyValue('--git-ref-color')).toBe(gitLaneColor(1))
    expect(labels[0].className).toContain('git-branch-current')
    expect(labels[1].className).toContain('git-branch-local')
    expect(labels[2].className).toContain('git-branch-remote-head')
    expect(labels[3].className).toContain('git-branch-remote')
    expect(labels[4].style.getPropertyValue('--git-ref-color')).toBe('')
    expect(labels[4].textContent).toBe('v1')
    expect(labels[5].textContent).toBe('origin/v1')
    const trackingBadges = [...labels[0].querySelectorAll<HTMLElement>('[data-tracking]')]
    expect(trackingBadges).toHaveLength(2)
    expect(trackingBadges.every((badge) => !badge.classList.contains('border'))).toBe(true)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps twenty lane colors separate from neutral tags and semantic ahead/behind badges', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const host = document.createElement('div')
  document.body.append(host)
  Object.defineProperty(host, 'clientWidth', { value: 1600 })
  const renderer = createRoot(host)
  const refs: GitGraphRef[] = [
    { name: 'main', kind: 'local', sha: 'a', ahead: 2, behind: 3 },
    { name: 'origin/main', kind: 'remote', sha: 'a' },
    { name: 'v1', kind: 'tag', sha: 'a' },
    { name: 'origin/v1', kind: 'remote-tag', sha: 'a' },
  ]
  const themes = [
    graphLanePaletteCssVars('#ffffff', false),
    graphLanePaletteCssVars('#1f1f1f', true),
  ]
  try {
    for (const vars of themes) {
      for (const [lane, key] of gitLaneKeys.entries()) {
        const foreground = gitLaneForeground(vars[`--c-graph-${key}`])
        await act(async () =>
          renderer.render(
            <GitRefBadges
              refs={refs}
              head
              branch="main"
              lane={lane}
              laneForeground={foreground}
              sources={['origin']}
              onMore={vi.fn()}
            />,
          ),
        )

        const current = host.querySelector<HTMLElement>('[title="main"]')!
        const remote = host.querySelector<HTMLElement>('[title="origin/main"]')!
        const tag = host.querySelector<HTMLElement>('[title="v1"]')!
        const remoteTag = host.querySelector<HTMLElement>('[title="origin/v1"]')!
        expect(current.style.getPropertyValue('--git-ref-color')).toBe(gitLaneColor(lane))
        expect(current.style.getPropertyValue('--git-ref-fg')).toBe(foreground)
        expect(remote.style.getPropertyValue('--git-ref-color')).toBe(gitLaneColor(lane))
        expect(current.classList.contains('git-branch-current')).toBe(true)
        expect(remote.classList.contains('git-branch-remote')).toBe(true)
        expect(tag.style.getPropertyValue('--git-ref-color')).toBe('')
        expect(remoteTag.style.getPropertyValue('--git-ref-color')).toBe('')
        expect(tag.className).toContain('text-fg/70')
        expect(remoteTag.className).toContain('text-fg/55')

        const ahead = current.querySelector<HTMLElement>('[data-tracking="ahead"]')!
        const behind = current.querySelector<HTMLElement>('[data-tracking="behind"]')!
        expect(ahead.textContent?.trim()).toBe('↑2 ahead')
        expect(behind.textContent?.trim()).toBe('↓3 behind')
        expect(ahead.getAttribute('aria-label')).toBe('2 ahead')
        expect(behind.getAttribute('aria-label')).toBe('3 behind')
        expect(ahead.classList.contains('git-tracking-ahead')).toBe(true)
        expect(behind.classList.contains('git-tracking-behind')).toBe(true)
        expect(ahead.style.getPropertyValue('--git-tracking-color')).toBe('')
        expect(behind.style.getPropertyValue('--git-tracking-color')).toBe('')
      }
    }
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps separate counters intact when actual font widths exceed estimates and recovers on resize', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let resize: ((entries: ResizeObserverEntry[]) => void) | undefined
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: (entries: ResizeObserverEntry[]) => void) {
        resize = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const host = document.createElement('div')
  document.body.append(host)
  let width = 400
  Object.defineProperty(host, 'clientWidth', { get: () => width })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('git-ref-badges') ? width * 0.9 - 4 : width
  })
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('git-ref-badges')
      ? [...this.children].reduce((sum, child) => sum + child.textContent!.length * 11 + 16, 0)
      : width
  })
  const renderer = createRoot(host)
  const onMore = vi.fn()
  const refs: GitGraphRef[] = [
    ...Array.from({ length: 30 }, (_, index) => ({
      name: `origin/feature-${index}`,
      kind: 'remote' as const,
      sha: '',
    })),
    { name: 'master', kind: 'local', sha: '' },
    { name: 'main', kind: 'local', sha: '' },
    ...Array.from({ length: 8 }, (_, index) => ({
      name: `tag-${index}`,
      kind: 'tag' as const,
      sha: '',
    })),
  ]
  try {
    await act(async () =>
      renderer.render(<GitRefBadges refs={refs} head branch="main" onMore={onMore} />),
    )
    const labels = [...host.querySelectorAll<HTMLElement>('[data-ref-kind]')]
    expect(labels[0].title).toBe('main')
    expect(labels[1].title).toBe('master')
    const branchMore = host.querySelector<HTMLButtonElement>('[data-ref-overflow="branch"]')!
    const tagMore = host.querySelector<HTMLButtonElement>('[data-ref-overflow="tag"]')!
    expect(branchMore).not.toBeNull()
    expect(tagMore).not.toBeNull()
    const strip = host.querySelector<HTMLElement>('.git-ref-badges')!
    expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth)
    expect(branchMore.className).not.toBe(tagMore.className)
    await act(async () => branchMore.click())
    const omittedBranches = onMore.mock.lastCall![1] as GitGraphRef[]
    expect(omittedBranches.every((ref) => ref.kind === 'remote')).toBe(true)
    expect(branchMore.textContent).toBe(`+${omittedBranches.length}`)
    expect(branchMore.getAttribute('data-tip')).toBe(
      omittedBranches.map((ref) => ref.name).join('\n'),
    )
    await act(async () => tagMore.click())
    const omittedTags = onMore.mock.lastCall![1] as GitGraphRef[]
    expect(omittedTags.every((ref) => ref.kind === 'tag')).toBe(true)
    expect(tagMore.textContent).toBe(`+${omittedTags.length}`)
    width = 10000
    await act(async () => {
      resize!([])
      await new Promise(requestAnimationFrame)
    })
    expect(host.querySelectorAll('[data-ref-kind]')).toHaveLength(refs.length)
    expect(host.querySelectorAll('[data-ref-overflow]')).toHaveLength(0)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('uses available description space for tags before collecting them into overflow', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let resize: ((entries: ResizeObserverEntry[]) => void) | undefined
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: (entries: ResizeObserverEntry[]) => void) {
        resize = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const host = document.createElement('div')
  document.body.append(host)
  let width = 400
  Object.defineProperty(host, 'clientWidth', { get: () => width })
  const renderer = createRoot(host)
  const refs: GitGraphRef[] = [
    { name: 'main', kind: 'local', sha: '' },
    ...Array.from({ length: 5 }, (_, index) => ({
      name: `tag-${index}`,
      kind: 'tag' as const,
      sha: '',
    })),
  ]
  try {
    await act(async () =>
      renderer.render(<GitRefBadges refs={refs} head branch="main" onMore={vi.fn()} />),
    )
    expect(host.querySelectorAll('[data-ref-kind="tag"]')).toHaveLength(5)
    expect(host.querySelector('button')).toBeNull()
    width = 180
    await act(async () => {
      resize!([])
      await new Promise(requestAnimationFrame)
    })
    expect(host.querySelector('[title="main"]')?.textContent).toBe('main')
    const shown = host.querySelectorAll('[data-ref-kind="tag"]').length
    expect(shown).toBeLessThan(5)
    expect(host.querySelector('button')!.textContent).toBe(`+${5 - shown}`)
    expect(host.querySelector('button')!.getAttribute('data-tip')).not.toContain('main')
    width = 400
    await act(async () => {
      resize!([])
      await new Promise(requestAnimationFrame)
    })
    expect(host.querySelectorAll('[data-ref-kind="tag"]')).toHaveLength(5)
    expect(host.querySelector('button')).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
