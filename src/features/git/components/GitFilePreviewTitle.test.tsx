import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitFilePreviewTitle } from './GitFilePreviewTitle'

it('exposes complete fallback titles across empty, short and long localized values', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const renderer = createRoot(host)
  try {
    for (const fallback of ['', 'Select a file', '请选择需要预览的文件'.repeat(20)]) {
      await act(async () => renderer.render(<GitFilePreviewTitle fallback={fallback} />))
      const title = host.querySelector('span')!
      expect(title.textContent).toBe(fallback)
      expect(title.title).toBe(fallback)
    }
  } finally {
    await act(async () => renderer.unmount())
    vi.unstubAllGlobals()
  }
})

it('preserves selectable paths and highlights only the extension or the complete extensionless name', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const renderer = createRoot(host)
  try {
    for (const [path, accent] of [
      ['src/view.tsx', '.tsx'],
      ['src/README', 'README'],
      ['src/.gitignore', '.gitignore'],
      ['dir.name/file', 'file'],
    ]) {
      await act(async () => renderer.render(<GitFilePreviewTitle file={{ path, status: 'M' }} />))
      expect(host.querySelector('[aria-label="M"]')?.textContent).toBe('M')
      expect(host.querySelectorAll('.git-file-marker')).toHaveLength(2)
      expect(host.querySelector('.git-file-marker svg')).not.toBeNull()
      expect(host.querySelector('.git-file-name')?.classList).toContain('font-semibold')
      expect(host.querySelector('.text-accent')?.textContent).toBe(accent)
      expect(host.querySelector('.select-text')?.textContent).toBe(path)
      expect(host.querySelector('.select-text')?.getAttribute('title')).toBe(path)
    }
    for (const status of ['U', 'UU', 'AA', 'DD', 'AU', 'UA', 'DU', 'UD']) {
      await act(async () =>
        renderer.render(<GitFilePreviewTitle file={{ path: 'file.txt', status }} />),
      )
      const marker = host.querySelector(`[aria-label="${status}"]`)
      expect(marker?.classList).toContain('text-conflict')
      expect(marker?.querySelector('svg')).not.toBeNull()
    }
  } finally {
    await act(async () => renderer.unmount())
    vi.unstubAllGlobals()
  }
})
