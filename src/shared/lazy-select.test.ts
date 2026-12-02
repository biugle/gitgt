import { expect, it, vi } from 'vitest'
const boundary = vi.hoisted(() => ({ enhance: vi.fn(() => () => {}) }))
vi.mock('./select-control', () => ({ enhanceSelects: boundary.enhance }))
it('does not attach controls or restore focus after the requesting page was disposed', async () => {
  const { enhanceSelects } = await import('./lazy-select')
  const host = document.createElement('div')
  host.innerHTML = '<select><option>A</option></select>'
  document.body.append(host)
  const ready = vi.fn(),
    dispose = enhanceSelects(host, ready)
  dispose()
  await vi.dynamicImportSettled()
  expect(boundary.enhance).not.toHaveBeenCalled()
  expect(ready).not.toHaveBeenCalled()
  host.remove()
})
