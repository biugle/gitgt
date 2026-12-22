import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { api, type GitFileBlame } from '../lib/ipc'
import { absoluteTime } from '../lib/format'
import { GitBlameView } from './GitBlameView'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it('puts a committed line timestamp first in the emphasized shared hover tooltip', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const authorTime = 1_700_000_000
  const blame: GitFileBlame = {
    lines: ['first', 'line', 'last'],
    truncated: false,
    ranges: [
      {
        startLine: 1,
        lineCount: 3,
        origLine: 1,
        origPath: 'file.ts',
        sha: 'a'.repeat(40),
        author: 'Author',
        authorEmail: 'author@example.invalid',
        authorTime,
        summary: 'Add a line',
        uncommitted: false,
        previousSha: null,
        previousPath: null,
      },
    ],
  }
  vi.spyOn(api, 'gitGraphBlame').mockResolvedValue(blame)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitBlameView root="/repo" rel="file.ts" />))
    const author = await vi.waitFor(() => {
      const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
        item.textContent?.includes('Author'),
      )
      expect(button).toBeDefined()
      return button!
    })
    expect(author.dataset.tipLeading).toBe(absoluteTime(authorTime))
    expect(author.dataset.tip?.split('\n').slice(0, 2)).toEqual([
      absoluteTime(authorTime),
      'a'.repeat(40),
    ])
    await act(async () =>
      renderer.render(
        <GitBlameView
          root="/repo"
          rel="file.ts"
          patch={'@@ -1,3 +1,3 @@\n first\n-before\n+line\n last\n'}
        />,
      ),
    )
    expect(host.querySelectorAll('[data-blame-changed]')).toHaveLength(1)
    expect(host.querySelector('[data-blame-changed] .diff-selectable')?.textContent).toBe('line')
    expect(host.textContent).toContain('first')
    expect(host.textContent).toContain('last')
  } finally {
    await act(async () => renderer.unmount())
  }
})
