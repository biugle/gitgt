import { expect, it, vi } from 'vitest'
import { installConfigurationRuntime } from './configuration-runtime'

const { reveal } = vi.hoisted(() => ({ reveal: vi.fn().mockResolvedValue(undefined) }))
vi.mock('./lib/api', () => ({ native: true, api: {} }))
vi.mock('./lib/error-log-api', () => ({ revealErrorLog: reveal }))

it('reveals the error log when the About text button is clicked', () => {
  const controller = new AbortController()
  const root = document.createElement('div')
  root.innerHTML =
    '<button class="text-button" data-view-error-log>查看错误日志 (error.log)</button>'
  document.body.append(root)
  reveal.mockClear()
  installConfigurationRuntime(controller.signal, root, vi.fn())
  root.querySelector<HTMLButtonElement>('[data-view-error-log]')!.click()
  expect(reveal).toHaveBeenCalledOnce()
  controller.abort()
  document.body.replaceChildren()
})
