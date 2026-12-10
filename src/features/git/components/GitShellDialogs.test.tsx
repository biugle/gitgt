import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { applyLocale, t } from '../i18n'
import { useUi } from '../store/ui'
import { GitShellDialogs } from './GitShellDialogs'

it('uses action-specific labels for dangerous confirmations and keeps Continue for neutral ones', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initial = useUi.getState()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  let pending!: Promise<boolean>
  try {
    await act(async () => renderer.render(<GitShellDialogs />))
    await act(async () => {
      pending = useUi.getState().confirm({
        title: 'Delete branch topic',
        message: 'This action cannot be undone.',
        danger: true,
      })
    })
    expect([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)?.textContent).toBe(
      'Delete branch topic',
    )
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click())
    await expect(pending).resolves.toBe(true)
    await act(async () => {
      pending = useUi
        .getState()
        .confirm({ title: 'Open branch picker', message: 'Choose a branch.' })
    })
    expect([...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)?.textContent).toBe(
      t('common.continue'),
    )
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click())
    await expect(pending).resolves.toBe(true)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useUi.getState().answerConfirm(false)
    useUi.setState(initial, true)
    vi.unstubAllGlobals()
  }
})

it('emphasizes dangerous counts and keeps selected names in a bounded scroll region', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initial = useUi.getState()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () => renderer.render(<GitShellDialogs />))
    for (const value of [1, 2, 9, 18, 99]) {
      await act(async () => {
        void useUi.getState().confirm({
          title: 'Delete tags',
          message: `Delete ${value} selected tags?`,
          emphasis: [{ value: String(value), className: 'font-bold text-danger' }],
          details: Array.from({ length: value }, (_, index) => `release/${index}`),
          danger: true,
        })
      })
      const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!
      const count = [...dialog.querySelectorAll('strong')].find(
        (node) => node.textContent === String(value),
      )
      expect(count?.className).toContain('font-bold')
      const details = dialog.querySelector<HTMLElement>('[role="list"]')!
      expect(details.className).toContain('overflow-y-auto')
      expect(details.querySelectorAll('[role="listitem"]')).toHaveLength(value)
      await act(async () => useUi.getState().answerConfirm(false))
    }
    await act(async () => {
      void useUi.getState().confirm({
        title: 'Delete local and remote tags',
        message: 'Delete selected tags?',
        details: [
          { label: 'local-tag', tone: 'default' },
          { label: 'origin/remote-tag', tone: 'remote' },
        ],
        danger: true,
      })
    })
    const remoteList = host.querySelector<HTMLElement>('[role="list"]')!
    expect(
      remoteList.querySelectorAll<HTMLElement>('[role="listitem"]')[0].className,
    ).not.toContain('font-semibold')
    expect(remoteList.querySelectorAll<HTMLElement>('[role="listitem"]')[1].className).toContain(
      'font-semibold text-danger/90',
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useUi.getState().answerConfirm(false)
    useUi.setState(initial, true)
    vi.unstubAllGlobals()
  }
})
