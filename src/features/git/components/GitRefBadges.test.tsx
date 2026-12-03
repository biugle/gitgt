import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitRefBadges } from './GitRefBadges'
import type { GitGraphRef } from '../lib/ipc'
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
      expect(node.style.getPropertyValue('--git-ref-color')).toBe('var(--c-success)')
    expect(labels[0].className).toContain('git-branch-current')
    expect(labels[1].className).toContain('git-branch-local')
    expect(labels[2].className).toContain('git-branch-remote-head')
    expect(labels[3].className).toContain('git-branch-remote')
    expect(labels[4].style.getPropertyValue('--git-ref-color')).toBe('')
    expect(labels[4].textContent).toBe('v1')
    expect(labels[5].textContent).toBe('origin/v1')
    expect(labels[0].querySelectorAll('[data-tracking]')).toHaveLength(2)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
