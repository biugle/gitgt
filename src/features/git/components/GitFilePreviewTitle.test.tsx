import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GitFilePreviewTitle } from './GitFilePreviewTitle'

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
  } finally {
    await act(async () => renderer.unmount())
    vi.unstubAllGlobals()
  }
})
