import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { applyLocale, t } from '../i18n'
import type { GitAction } from '../lib/ipc'
import { GitActionTriggerPopover } from './GitActionTriggerPopover'

it('keeps the trigger prompt anchored to Actions with a visible direction arrow', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const host = document.createElement('div')
  document.body.append(host)
  const anchor = document.createElement('button')
  document.body.append(anchor)
  const anchorRect = { left: 700, right: 760, top: 28, bottom: 52, width: 60, height: 24 }
  anchor.getBoundingClientRect = () => anchorRect as DOMRect
  const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
  const popoverRect = { top: 0, bottom: 160, width: 340, height: 160 }
  const rectSpy = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-git-action-trigger-prompt')) {
        const left = Number.parseFloat(this.style.left) || 0
        return { ...popoverRect, left, right: left + popoverRect.width } as DOMRect
      }
      return originalGetBoundingClientRect.call(this)
    })
  const renderer = createRoot(host)
  const action: GitAction = { id: 'deploy', name: 'Deploy', command: 'echo deploy' }

  try {
    await act(async () =>
      renderer.render(
        <GitActionTriggerPopover
          prompt={{
            id: 'prompt-1',
            action,
            condition: 'PUSH',
            branches: ['main'],
            showOutput: false,
            deadline: Date.now() + 10_000,
          }}
          anchor={anchor}
          onRun={() => {}}
          onCancel={() => {}}
        />,
      ),
    )

    const popover = document.querySelector<HTMLElement>('[data-git-action-trigger-prompt]')!
    expect(popover.getAttribute('aria-label')).toBe(t('git.actions.trigger.promptTitle'))
    expect(popover.querySelector('[data-git-action-trigger-arrow]')).not.toBeNull()
    expect(popover.style.left).toBe('420px')
    expect(popover.style.top).toBe('54px')
    expect(popover.querySelector<HTMLElement>('[data-git-action-trigger-arrow]')?.style.left).toBe(
      '310px',
    )
  } finally {
    await act(async () => renderer.unmount())
    rectSpy.mockRestore()
    anchor.remove()
    host.remove()
    vi.unstubAllGlobals()
  }
})
