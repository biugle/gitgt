import { expect, it, vi } from 'vitest'
import { loadShellCatalog } from './i18n'
import { installErrorReporting, reportFailure } from './shell-errors'

it('shows localized time and source badges and copies the latest failure', async () => {
  await loadShellCatalog('zh-CN')
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_ERROR_BEACON', '')
  const clipboardWrite = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText: clipboardWrite }, userAgent: 'test' })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
  document.documentElement.lang = 'zh-CN'
  document.body.innerHTML = ''
  installErrorReporting()
  try {
    reportFailure(new Error('graph exploded'), 'graph')
    const dialog = document.querySelector('[data-failure-overlay]')!
    expect(dialog).not.toBeNull()
    expect(dialog.querySelector('[role="alertdialog"]')).not.toBeNull()
    expect(dialog.querySelector('[data-failure-message]')?.textContent).toBe('graph exploded')
    expect(dialog.querySelector('[data-failure-detail]')?.textContent).toContain('graph exploded')
    expect(dialog.querySelector('[data-failure-status]')?.textContent).toBe('错误')
    expect(dialog.querySelector('[data-failure-kind]')?.textContent).toBe('提交图')
    expect(dialog.querySelector('[data-failure-time]')?.getAttribute('datetime')).toMatch(
      /^\d{4}-\d\d-\d\dT/,
    )
    const headerClose = dialog.querySelector<HTMLButtonElement>('[data-failure-header-close]')!
    expect(headerClose.getAttribute('aria-label')).toBe('关闭')
    expect(headerClose.getAttribute('data-tip')).toBe('关闭')
    const copy = dialog.querySelector<HTMLButtonElement>('[data-failure-copy]')!
    expect(copy.textContent).toBe('复制详情')
    expect(dialog.querySelector('[data-failure-reload]')).not.toBeNull()

    // A second failure reuses the same surface and counts the repeats.
    reportFailure(new Error('second'), 'render')
    expect(document.querySelectorAll('[data-failure-overlay]').length).toBe(1)
    expect(document.querySelector('[data-failure-message]')?.textContent).toBe('second')
    expect(document.querySelector('[data-failure-count]')?.textContent).toContain('第 2 次')
    copy.click()
    await vi.waitFor(() => expect(clipboardWrite).toHaveBeenCalledOnce())
    expect(clipboardWrite.mock.calls[0][0]).toContain('second')
    expect(clipboardWrite.mock.calls[0][0]).not.toContain('graph exploded')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('[data-failure-overlay]')).not.toBeNull()
    document.querySelector<HTMLButtonElement>('[data-failure-close]')!.click()
    expect(document.querySelector('[data-failure-overlay]')).toBeNull()
  } finally {
    document.querySelector<HTMLButtonElement>('[data-failure-close]')?.click()
    document.documentElement.lang = ''
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})

it('describes non-Error failures without throwing', () => {
  vi.stubEnv('VITE_ERROR_BEACON', '')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
  document.body.innerHTML = ''
  installErrorReporting()
  try {
    reportFailure({ code: 42, reason: 'nope' }, 'render')
    expect(document.querySelector('[data-failure-message]')?.textContent).toContain('42')
    expect(document.querySelector('[data-failure-detail]')?.textContent).toContain('nope')
    document.querySelector<HTMLButtonElement>('[data-failure-header-close]')!.click()
    expect(document.querySelector('[data-failure-overlay]')).toBeNull()
  } finally {
    document.querySelector<HTMLButtonElement>('[data-failure-close]')?.click()
    document.body.innerHTML = ''
    vi.unstubAllEnvs()
  }
})

it('sends diagnostics only to an explicitly configured development endpoint', () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_ERROR_BEACON', 'https://errors.example.test/report')
  document.body.innerHTML = ''
  try {
    vi.stubEnv('DEV', false)
    reportFailure(new Error('production failure'), 'window')
    expect(fetchMock).not.toHaveBeenCalled()

    vi.stubEnv('DEV', true)
    reportFailure(new Error('development failure'), 'window')
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://errors.example.test/report'),
      expect.objectContaining({ method: 'POST' }),
    )

    vi.stubEnv('VITE_ERROR_BEACON', 'file:///tmp/report')
    reportFailure(new Error('invalid endpoint'), 'window')
    expect(fetchMock).toHaveBeenCalledOnce()
  } finally {
    document.querySelector<HTMLButtonElement>('[data-failure-close]')?.click()
    document.body.innerHTML = ''
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

it('keeps browser resize delivery warnings nonblocking while still reporting real exceptions', () => {
  installErrorReporting()
  const message = 'ResizeObserver loop completed with undelivered notifications.'
  const dialog = () => document.querySelector('[data-failure-overlay]')
  try {
    for (const warning of [message, 'ResizeObserver loop limit exceeded']) {
      window.dispatchEvent(
        new ErrorEvent('error', { message: warning, filename: 'tauri://localhost#/repository' }),
      )
      expect(dialog()).toBeNull()
    }
    window.dispatchEvent(new ErrorEvent('error', { message, error: new Error(message) }))
    expect(dialog()?.querySelector('[data-failure-message]')?.textContent).toBe(message)
  } finally {
    document.querySelector<HTMLButtonElement>('[data-failure-close]')?.click()
  }
})
